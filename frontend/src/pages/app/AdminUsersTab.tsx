import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { api, type AdminUser } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import Loader from '../../components/Loader.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

function formatBan(user: AdminUser, labels: { forever: string; none: string }): string {
  if (user.banPermanent) return labels.forever;
  if (typeof user.bannedUntil === 'number' && user.bannedUntil > Date.now()) {
    return new Date(user.bannedUntil).toLocaleString();
  }
  return labels.none;
}

export default function AdminUsersTab() {
  const { t } = useT();

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [error, setError] = useState('');
  const [minutesByUser, setMinutesByUser] = useState<Record<string, string>>({});

  const loadUsers = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.admin.listUsers();
      setUsers(response.users);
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

  if (loading) {
    return (
      <div className="dashboard-empty">
        <Loader label={t('loading')} />
      </div>
    );
  }

  return (
    <div className="dashboard admin-users-tab">
      <div className="dashboard-header admin-users-header">
        <h1 className="dashboard-title">{t('adminUsersTitle')}</h1>
        <button className="btn" onClick={() => void loadUsers()}>{t('adminUsersRefresh')}</button>
      </div>
      <p className="admin-users-meta">{t('adminUsersRegularCount')}: {regularUsersCount}</p>
      {error && <div className="auth-error">{error}</div>}
      <div className="admin-users-table-wrap">
        <table className="admin-users-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>{t('adminUsersRole')}</th>
              <th>{t('adminUsersVerified')}</th>
              <th>{t('adminUsersBan')}</th>
              <th>{t('adminUsersCreated')}</th>
              <th>{t('adminUsersActions')}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => {
              const isAdmin = user.role === 'admin';
              return (
                <tr key={user.id}>
                  <td>{user.email}</td>
                  <td>{isAdmin ? t('adminUsersRoleAdmin') : t('adminUsersRoleUser')}</td>
                  <td>{user.emailVerified ? t('adminUsersYes') : t('adminUsersNo')}</td>
                  <td>{formatBan(user, { forever: t('adminUsersBanForever'), none: t('adminUsersNo') })}</td>
                  <td>{new Date(user.createdAt).toLocaleString()}</td>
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
    </div>
  );
}
