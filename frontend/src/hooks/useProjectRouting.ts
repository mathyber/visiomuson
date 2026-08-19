import { useEffect, useRef, type RefObject } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { api, type Project, type User } from '../api/client.js';

interface Params {
  projectId?: string;
  demoProjectId?: string;
  authLoading: boolean;
  canEditDemoProject: boolean;
  user: User | null;
  currentProject: Project | null;
  onProjectLoad: (project: Project) => Promise<void>;
  onProjectLoadingChange?: (loading: boolean) => void;
  onDemoModeChange: (isDemo: boolean) => void;
  onProjectNameChange: (name: string) => void;
  navigate: NavigateFunction;
  // Set while a "save and leave" navigation is already in flight, so the id-assigned-on-save
  // URL sync below doesn't fire its own REPLACE navigate in the middle of it - that REPLACE
  // resets react-router's navigation blocker to 'unblocked' out from under the pending proceed().
  suppressUrlSyncRef?: RefObject<boolean>;
}

export function useProjectRouting({
  projectId,
  demoProjectId,
  authLoading,
  canEditDemoProject,
  user,
  currentProject,
  onProjectLoad,
  onProjectLoadingChange,
  onDemoModeChange,
  onProjectNameChange,
  navigate,
  suppressUrlSyncRef,
}: Params) {
  const urlProjectAttemptedRef = useRef(false);

  useEffect(() => {
    onProjectNameChange(currentProject?.name ?? '');
  }, [currentProject, onProjectNameChange]);

  useEffect(() => {
    if (!currentProject) return;
    if (suppressUrlSyncRef?.current) return;
    const path = demoProjectId && currentProject.id === demoProjectId
      ? `/demo-projects/${currentProject.id}`
      : `/projects/${currentProject.id}`;
    if (window.location.pathname !== path) {
      navigate(path, { replace: true });
    }
  }, [currentProject, navigate, demoProjectId, suppressUrlSyncRef]);

  useEffect(() => {
    if (urlProjectAttemptedRef.current) return;
    if (!projectId && !demoProjectId) return;

    if (demoProjectId) {
      urlProjectAttemptedRef.current = true;
      onProjectLoadingChange?.(true);
      api.demoProjects.get(demoProjectId)
        .then(async (project) => {
          await onProjectLoad(project);
          onDemoModeChange(!canEditDemoProject);
        })
        .catch(() => navigate('/demo-projects', { replace: true }))
        .finally(() => onProjectLoadingChange?.(false));
      return;
    }

    if (authLoading) return;
    if (!user) return;
    if (!projectId) return;
    if (currentProject?.id === projectId) {
      urlProjectAttemptedRef.current = true;
      return;
    }

    urlProjectAttemptedRef.current = true;
    onProjectLoadingChange?.(true);
    api.projects.get(projectId)
      .then((project) => onProjectLoad(project))
      .catch(() => navigate('/projects/new', { replace: true }))
      .finally(() => onProjectLoadingChange?.(false));
  }, [authLoading, user, projectId, demoProjectId, canEditDemoProject, onProjectLoad, onProjectLoadingChange, onDemoModeChange, navigate, currentProject]);
}
