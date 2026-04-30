import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { projects } from '../db/schema.js';
import { authenticate, requireVerifiedEmail } from '../auth/middleware.js';
import { analyzeTrackForProjectGeneration } from './audioAnalysis.js';
import { planProjectWithLlm } from './projectPlanner.js';
import {
  assertAiProjectGenerationAvailable,
  getAiProjectGenerationUsage,
  incrementAiProjectGenerationUsage,
  type FeatureUsageSnapshot,
} from './usage.js';

interface GenerateBody {
  styleIntent?: string;
}

export default async function aiProjectGenerationRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', requireVerifiedEmail);

  app.get('/project-generation/usage', async (request, reply) => {
    const usage = getAiProjectGenerationUsage(request.userId!, request.userRole);
    return reply.send({ usage });
  });

  app.post<{ Params: { projectId: string }; Body: GenerateBody }>(
    '/project-generation/:projectId',
    async (request, reply) => {
      const userId = request.userId!;
      let usageBefore: FeatureUsageSnapshot;
      try {
        usageBefore = assertAiProjectGenerationAvailable(userId, request.userRole);
      } catch (err) {
        return sendFeatureError(reply, err);
      }

      const project = db
        .select()
        .from(projects)
        .where(and(eq(projects.id, request.params.projectId), eq(projects.userId, userId)))
        .get();

      if (!project) {
        return reply.status(404).send({ error: 'Project not found' });
      }
      if (!project.audioPath) {
        return reply.status(400).send({
          error: 'Project audio file is required',
          errorCode: 'AI_GENERATION_AUDIO_REQUIRED',
        });
      }

      try {
        const analysis = await analyzeTrackForProjectGeneration(project.audioPath);
        const plan = await planProjectWithLlm(analysis, {
          trackName: project.audioFileName,
          styleIntent: request.body?.styleIntent,
        });
        const { settings } = plan;
        const now = Date.now();
        db
          .update(projects)
          .set({
            settings: JSON.stringify(settings),
            updatedAt: now,
          })
          .where(eq(projects.id, project.id))
          .run();

        const usage = incrementAiProjectGenerationUsage(userId, request.userRole);
        return reply.send({
          project: {
            id: project.id,
            name: project.name,
            audioFileName: project.audioFileName,
            audioUrl: `/api/projects/${project.id}/audio`,
            isDemoProject: project.isDemoProject,
            settings,
            createdAt: project.createdAt,
            updatedAt: now,
          },
          usage,
          analysisSummary: {
            durationSec: analysis.durationSec,
            bpm: analysis.global.bpm,
            sections: analysis.timeline.sections.length,
            confidence: analysis.quality.overallConfidence,
            warnings: analysis.quality.warnings,
          },
          debugReport: request.userRole === 'admin' ? plan.debugReport : undefined,
        });
      } catch (err) {
        if ((err as Error & { code?: string }).code === 'AI_LLM_NOT_CONFIGURED') {
          return reply.status(503).send({
            error: 'AI project generation is not configured',
            errorCode: 'AI_LLM_NOT_CONFIGURED',
            usage: usageBefore,
          });
        }
        if ((err as Error & { code?: string }).code === 'AI_LLM_REQUEST_FAILED') {
          return reply.status(502).send({
            error: 'LLM request failed',
            errorCode: 'AI_LLM_REQUEST_FAILED',
          });
        }
        request.log.error({ err }, 'AI project generation failed');
        return reply.status(500).send({
          error: 'AI project generation failed',
          errorCode: 'AI_GENERATION_FAILED',
        });
      }
    },
  );
}

function sendFeatureError(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, err: unknown) {
  const coded = err as Error & { code?: string; usage?: FeatureUsageSnapshot };
  if (coded.code === 'AI_LLM_NOT_CONFIGURED') {
    return reply.status(503).send({
      error: coded.message,
      errorCode: coded.code,
      usage: coded.usage,
    });
  }
  if (coded.code === 'AI_GENERATION_DAILY_LIMIT_EXCEEDED') {
    return reply.status(429).send({
      error: coded.message,
      errorCode: coded.code,
      limit: coded.usage?.limit,
      used: coded.usage?.used,
      remaining: coded.usage?.remaining,
      resetAt: coded.usage?.resetAt,
      usage: coded.usage,
    });
  }
  return reply.status(500).send({ error: 'Feature usage check failed' });
}
