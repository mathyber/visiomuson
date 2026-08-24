import { Fragment, useEffect, useMemo, useState } from 'react';
import { api, type AdminAiEffectGeneration } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import AdminPagination from '../../components/AdminPagination.js';
import { formatDateTime } from '../../utils/formatDateTime.js';

const OUTCOME_LABEL_KEYS = {
  ok: 'adminAiEffectGenerationsOutcomeOk',
  moderation_rejected: 'adminAiEffectGenerationsOutcomeModerationRejected',
  generation_failed: 'adminAiEffectGenerationsOutcomeGenerationFailed',
  validation_rejected: 'adminAiEffectGenerationsOutcomeValidationRejected',
} as const;

const KIND_LABEL_KEYS = {
  generate: 'adminAiEffectGenerationsKindGenerate',
  refine: 'adminAiEffectGenerationsKindRefine',
  story: 'adminAiEffectGenerationsKindStory',
} as const;

const TARGET_LABEL_KEYS = {
  effect: 'adminAiEffectGenerationsTargetEffect',
  processor: 'adminAiEffectGenerationsTargetProcessor',
} as const;

function formatParamSchema(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

const PAGE_SIZE = 20;

export default function AdminAiEffectGenerationsTab() {
  const { t } = useT();

  const [items, setItems] = useState<AdminAiEffectGeneration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(0);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.admin.listAiEffectGenerations();
      setItems(res.items);
      setPage(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiEffectGenerationsLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  // "Rejected" = anything that did not end in a confirmed verify acceptance — backend-side
  // rejections (moderation/generation/validation) and verify-rejected candidates alike, since both
  // mean the attempt never became a working effect. This overstates real user pain, though: most
  // rejected attempts get silently retried within the same click and the user never sees them —
  // see failedGroupsStat below for the metric that actually reflects what the user experienced.
  const rejectedPercent = useMemo(() => {
    if (items.length === 0) return null;
    const rejected = items.filter((i) => i.verifyStatus !== 'accepted').length;
    return Math.round((rejected / items.length) * 100);
  }, [items]);

  // Groups (groupId) = one Generate/Fix click, possibly spanning several retried attempts. A group
  // "succeeded" if any attempt in it was verify-accepted; otherwise every attempt in that click
  // failed and the user was left with nothing — this is the number that actually reflects user pain,
  // unlike the raw per-attempt rejectedPercent above which counts silently self-healed retries too.
  const failedGroupsStat = useMemo(() => {
    if (items.length === 0) return null;
    const groups = new Map<string, AdminAiEffectGeneration[]>();
    for (const item of items) {
      const arr = groups.get(item.groupId);
      if (arr) arr.push(item);
      else groups.set(item.groupId, [item]);
    }
    const total = groups.size;
    const failed = [...groups.values()].filter((attempts) => !attempts.some((a) => a.verifyStatus === 'accepted')).length;
    return { percent: Math.round((failed / total) * 100), total, failed };
  }, [items]);

  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageItems = useMemo(
    () => items.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE),
    [items, currentPage],
  );

  const handleDelete = async (item: AdminAiEffectGeneration) => {
    setBusyId(item.id);
    setError('');
    try {
      await api.admin.deleteAiEffectGeneration(item.id);
      setItems((prev) => prev.filter((e) => e.id !== item.id));
      setExpandedId((prev) => (prev === item.id ? null : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiEffectGenerationsUpdateFailed'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <TabContentBlock
      label="adminAiEffectGenerationsTitle"
      loading={loading}
      noData={items.length === 0 && t('adminAiEffectGenerationsNoItems')}
      onClickButton={() => void load()}
      buttonLabel="adminAiEffectGenerationsRefresh"
      description={
        <span className="sb-row" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{t('adminAiEffectGenerationsSubtitle')}</span>
          {rejectedPercent !== null && (
            <span>— {t('adminAiEffectGenerationsRejectedPercent')}: {rejectedPercent}% ({items.length})</span>
          )}
          {failedGroupsStat !== null && (
            <span>— {t('adminAiEffectGenerationsFailedGroupsPercent')}: {failedGroupsStat.percent}% ({failedGroupsStat.failed}/{failedGroupsStat.total})</span>
          )}
        </span>
      }
      error={error}
    >
      <div className="admin-users-table-wrap">
        <table className="admin-users-table">
          <thead>
            <tr>
              <th>{t('adminAiEffectGenerationsTime')}</th>
              <th>{t('adminAiEffectGenerationsUser')}</th>
              <th>{t('adminAiEffectGenerationsKind')}</th>
              <th>{t('adminAiEffectGenerationsTarget')}</th>
              <th>{t('adminAiEffectGenerationsGroup')}</th>
              <th>{t('adminAiEffectGenerationsModel')}</th>
              <th>{t('adminAiEffectGenerationsPrompt')}</th>
              <th>{t('adminAiEffectGenerationsOutcome')}</th>
              <th>{t('adminAiEffectGenerationsVerify')}</th>
              <th>{t('adminUsersActions')}</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((item) => {
              const expanded = expandedId === item.id;
              const promptText = item.kind === 'refine'
                ? `${item.prompt}\n\n${t('adminAiEffectGenerationsDetailInstruction')}: ${item.instruction ?? ''}`
                : item.prompt;
              return (
                <Fragment key={item.id}>
                  <tr>
                    <td>{formatDateTime(item.createdAt)}</td>
                    <td title={item.userId ?? ''}>{item.userEmail ?? item.userId ?? '—'}</td>
                    <td>{t(KIND_LABEL_KEYS[item.kind])}</td>
                    <td>{t(TARGET_LABEL_KEYS[item.target])}</td>
                    <td title={item.groupId}>{item.groupId.slice(0, 6)} #{item.attemptNumber}</td>
                    <td title={item.model ?? ''}>{item.modelProvider ? `${item.modelProvider}: ${item.model}` : '—'}</td>
                    <td title={promptText} style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.hadImage && <span title={t('adminAiEffectGenerationsHadImage')}>📎 </span>}
                      {item.prompt}
                    </td>
                    <td>{t(OUTCOME_LABEL_KEYS[item.outcome])}</td>
                    <td>
                      {item.verifyStatus === 'accepted' && t('adminAiEffectGenerationsVerifyAccepted')}
                      {item.verifyStatus === 'rejected' && (
                        <span title={item.verifyReason ?? ''}>{t('adminAiEffectGenerationsVerifyRejected')}</span>
                      )}
                      {!item.verifyStatus && '—'}
                    </td>
                    <td>
                      <div className="admin-users-actions">
                        <button className="btn" onClick={() => setExpandedId(expanded ? null : item.id)}>
                          {expanded ? t('adminAiEffectGenerationsHideDetails') : t('adminAiEffectGenerationsViewDetails')}
                        </button>
                        <button className="profile-danger-btn" disabled={busyId === item.id} onClick={() => void handleDelete(item)}>
                          {t('adminUsersDeleteBtn')}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {expanded && (
                    <tr>
                      <td colSpan={10}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                          <div>
                            <strong>{t('adminAiEffectGenerationsDetailPrompt')}:</strong>
                            <div style={{ whiteSpace: 'pre-wrap' }}>{item.prompt}</div>
                          </div>
                          {item.instruction && (
                            <div>
                              <strong>{t('adminAiEffectGenerationsDetailInstruction')}:</strong>
                              <div style={{ whiteSpace: 'pre-wrap' }}>{item.instruction}</div>
                            </div>
                          )}
                          {item.verifyStatus === 'rejected' && (
                            <div>
                              <strong>{t('adminAiEffectGenerationsDetailVerifyReason')}:</strong>
                              <div style={{ whiteSpace: 'pre-wrap' }}>
                                [{item.verifyKind === 'compile' ? t('adminAiEffectGenerationsVerifyKindCompile') : t('adminAiEffectGenerationsVerifyKindRuntime')}] {item.verifyReason}
                              </div>
                            </div>
                          )}
                          <div>
                            <strong>{t('adminAiEffectGenerationsDetailCode')}:</strong>
                            <pre style={{ maxWidth: '70vw', maxHeight: 300, overflow: 'auto', background: 'var(--panel-bg, #1a1a1a)', padding: 8, borderRadius: 4 }}>
                              {item.code ?? t('adminAiEffectGenerationsDetailNone')}
                            </pre>
                          </div>
                          <div>
                            <strong>{t('adminAiEffectGenerationsDetailParams')}:</strong>
                            <pre style={{ maxWidth: 300, maxHeight: 300, overflow: 'auto', background: 'var(--panel-bg, #1a1a1a)', padding: 8, borderRadius: 4 }}>
                              {formatParamSchema(item.paramSchema) ?? t('adminAiEffectGenerationsDetailNone')}
                            </pre>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <AdminPagination page={currentPage} pageCount={pageCount} onChange={setPage} />
    </TabContentBlock>
  );
}
