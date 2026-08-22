import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Plus, Minus } from 'lucide-react';
import { api, type AdminUser } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import AdminPagination from '../../components/AdminPagination.js';
import { formatBytes } from '../../utils/formatBytes.js';
import { formatDateTime } from '../../utils/formatDateTime.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

const PAGE_SIZE = 20;

function formatBan(user: AdminUser, labels: { forever: string; none: string }): string {
  if (user.banPermanent) return labels.forever;
  if (typeof user.bannedUntil === 'number' && user.bannedUntil > Date.now()) {
    return formatDateTime(user.bannedUntil);
  }
  return labels.none;
}

export default function AdminUsersTab() {
  const { t } = useT();

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [totalStorageUsedBytes, setTotalStorageUsedBytes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [error, setError] = useState('');
  const [minutesByUser, setMinutesByUser] = useState<Record<string, string>>({});
  const [creditsAmountByUser, setCreditsAmountByUser] = useState<Record<string, string>>({});
  const [page, setPage] = useState(0);

  const loadUsers = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.admin.listUsers();
      setUsers(response.users);
      setTotalStorageUsedBytes(Math.max(0, response.totalStorageUsedBytes ?? 0));
      setPage(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminUsersLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const regularUsersCount = useMemo(
    () => users.filter((user) => user.role !== 'admin').length,
    [users],
  );

  const pageCount = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageUsers = useMemo(
    () => users.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE),
    [users, currentPage],
  );

  const setDefaultMinutes = (userId: string) => {
    setMinutesByUser((prev) => ({ ...prev, [userId]: prev[userId] ?? '60' }));
  };

  const handleBanForMinutes = async (userId: string) => {
    const value = Number(minutesByUser[userId] ?? 60);
    if (!Number.isFinite(value) || value <= 0) {
      setError(t('adminUsersInvalidMinutes'));
      return;
    }
    setError('');
    try {
      await api.admin.banUser(userId, { durationMinutes: value });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminUsersBanFailed'));
    }
  };

  const handlePermanentBan = async (userId: string) => {
    setError('');
    try {
      await api.admin.banUser(userId, { permanent: true });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminUsersBanFailed'));
    }
  };

  const handleUnban = async (userId: string) => {
    setError('');
    try {
      await api.admin.banUser(userId, { clear: true });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminUsersUnbanFailed'));
    }
  };

  const handleToggleBatchPipelineAccess = async (userId: string, enabled: boolean) => {
    setError('');
    try {
      await api.admin.setBatchPipelineAccess(userId, enabled);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminUsersBatchPipelineToggleFailed'));
    }
  };

  const handleToggleAiEffectsAccess = async (userId: string, enabled: boolean) => {
    setError('');
    try {
      await api.admin.setAiEffectsAccess(userId, enabled);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminUsersAiEffectsToggleFailed'));
    }
  };

  const handleGrantBonusCredits = async (userId: string, sign: 1 | -1) => {
    const raw = Number(creditsAmountByUser[userId] ?? '');
    if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw <= 0) {
      setError(t('adminUsersBonusCreditsInvalidAmount'));
      return;
    }
    setError('');
    try {
      await api.admin.grantAiCredits(userId, raw * sign);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminUsersBonusCreditsFailed'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.admin.deleteUser(deleteTarget.id);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminUsersDeleteFailed'));
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  return (
    <TabContentBlock
      label='adminUsersTitle'
      loading={loading}
      noData={users.length === 0 && t('adminUsersNoUsers')}
      onClickButton={() => void loadUsers()}
      buttonLabel='adminUsersRefresh'
      description={`${t('adminUsersRegularCount')}: ${regularUsersCount} · ${t('adminUsersTotalStorage')}: ${formatBytes(totalStorageUsedBytes)}`}
      error={error}
    >
      <div className="admin-users-table-wrap">
        <table className="admin-users-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>{t('adminUsersRole')}</th>
              <th>{t('adminUsersVerified')}</th>
              <th>{t('adminUsersBan')}</th>
              <th>{t('adminUsersBatchPipelineAccess')}</th>
              <th>{t('adminUsersAiEffectsAccess')}</th>
              <th>{t('adminUsersBonusCredits')}</th>
              <th>{t('adminUsersStorage')}</th>
              <th>{t('adminUsersCreated')}</th>
              <th>{t('adminUsersActions')}</th>
            </tr>
          </thead>
          <tbody>
            {pageUsers.map((user) => {
              const isAdmin = user.role === 'admin';
              return (
                <tr key={user.id}>
                  <td>{user.email}</td>
                  <td>{isAdmin ? t('adminUsersRoleAdmin') : t('adminUsersRoleUser')}</td>
                  <td>{user.emailVerified ? t('adminUsersYes') : t('adminUsersNo')}</td>
                  <td>{formatBan(user, { forever: t('adminUsersBanForever'), none: t('adminUsersNo') })}</td>
                  <td>
                    <button
                      className="btn"
                      onClick={() => void handleToggleBatchPipelineAccess(user.id, !user.batchPipelineEnabled)}
                    >
                      {user.batchPipelineEnabled ? t('adminUsersBatchPipelineDisableBtn') : t('adminUsersBatchPipelineEnableBtn')}
                    </button>
                  </td>
                  <td>
                    <button
                      className="btn"
                      onClick={() => void handleToggleAiEffectsAccess(user.id, !user.aiEffectsEnabled)}
                    >
                      {user.aiEffectsEnabled ? t('adminUsersAiEffectsDisableBtn') : t('adminUsersAiEffectsEnableBtn')}
                    </button>
                  </td>
                  <td>
                    <div className="admin-users-actions">
                      <span>{user.bonusAiCreditsBalance}</span>
                      <input
                        type="number"
                        min={1}
                        className="auth-input admin-users-minutes"
                        value={creditsAmountByUser[user.id] ?? ''}
                        placeholder={t('adminUsersBonusCreditsAmount')}
                        onChange={(event) => {
                          const value = event.target.value;
                          setCreditsAmountByUser((prev) => ({ ...prev, [user.id]: value }));
                        }}
                      />
                      <button
                        className="btn btn-icon"
                        title={t('adminUsersBonusCreditsGrantBtn')}
                        onClick={() => void handleGrantBonusCredits(user.id, 1)}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        className="btn btn-icon"
                        title={t('adminUsersBonusCreditsRevokeBtn')}
                        onClick={() => void handleGrantBonusCredits(user.id, -1)}
                      >
                        <Minus size={14} />
                      </button>
                    </div>
                  </td>
                  <td title={`${t('storageProjectMedia')}: ${formatBytes(user.projectMediaBytes)}`}>
                    {formatBytes(user.storageUsedBytes)}
                  </td>
                  <td>{formatDateTime(user.createdAt)}</td>
                  <td>
                    {isAdmin ? (
                      <span className="admin-users-disabled">{t('adminUsersProtected')}</span>
                    ) : (
                      <div className="admin-users-actions">
                        <input
                          type="number"
                          min={1}
                          className="auth-input admin-users-minutes"
                          value={minutesByUser[user.id] ?? ''}
                          placeholder={t('adminUsersMinutes')}
                          onFocus={() => setDefaultMinutes(user.id)}
                          onChange={(event) => {
                            const value = event.target.value;
                            setMinutesByUser((prev) => ({ ...prev, [user.id]: value }));
                          }}
                        />
                        <button className="btn" onClick={() => void handleBanForMinutes(user.id)}>{t('adminUsersBanBtn')}</button>
                        <button className="btn" onClick={() => void handlePermanentBan(user.id)}>{t('adminUsersBanForeverBtn')}</button>
                        <button className="btn" onClick={() => void handleUnban(user.id)}>{t('adminUsersUnbanBtn')}</button>
                        <button className="profile-danger-btn" onClick={() => setDeleteTarget(user)}>{t('adminUsersDeleteBtn')}</button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AdminPagination page={currentPage} pageCount={pageCount} onChange={setPage} />

      {deleteTarget && (
        <Suspense fallback={null}>
          <Modal title={t('adminUsersDeleteModalTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('adminUsersDeleteModalWarning')}
              context={deleteTarget.email}
              confirmLabel={t('adminUsersDeleteModalConfirm')}
              cancelLabel={t('cancel')}
              confirmDisabled={deleting}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={() => void handleDelete()}
            />
          </Modal>
        </Suspense>
      )}
    </TabContentBlock>
  );
}
