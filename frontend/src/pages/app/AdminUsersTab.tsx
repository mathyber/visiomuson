import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { api, type AdminUser } from '../../api/client.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

function formatBan(user: AdminUser): string {
  if (user.banPermanent) return 'Навсегда';
  if (typeof user.bannedUntil === 'number' && user.bannedUntil > Date.now()) {
    return new Date(user.bannedUntil).toLocaleString();
  }
  return 'Нет';
}

export default function AdminUsersTab() {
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
      setError(err instanceof Error ? err.message : 'Не удалось загрузить пользователей');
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
      setError('Введите корректное количество минут');
      return;
    }
    setError('');
    try {
      await api.admin.banUser(userId, { durationMinutes: value });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выдать бан');
    }
  };

  const handlePermanentBan = async (userId: string) => {
    setError('');
    try {
      await api.admin.banUser(userId, { permanent: true });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выдать бан');
    }
  };

  const handleUnban = async (userId: string) => {
    setError('');
    try {
      await api.admin.banUser(userId, { clear: true });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось снять бан');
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
      setError(err instanceof Error ? err.message : 'Не удалось удалить пользователя');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  if (loading) return <div className="dashboard-empty">Loading users...</div>;

  return (
    <div className="dashboard admin-users-tab">
      <div className="dashboard-header admin-users-header">
        <h1 className="dashboard-title">Пользователи</h1>
        <button className="btn" onClick={() => void loadUsers()}>Обновить</button>
      </div>
      <p className="admin-users-meta">Обычных пользователей: {regularUsersCount}</p>
      {error && <div className="auth-error">{error}</div>}
      <div className="admin-users-table-wrap">
        <table className="admin-users-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Роль</th>
              <th>Вериф.</th>
              <th>Бан</th>
              <th>Создан</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => {
              const isAdmin = user.role === 'admin';
              return (
                <tr key={user.id}>
                  <td>{user.email}</td>
                  <td>{isAdmin ? 'Админ' : 'Пользователь'}</td>
                  <td>{user.emailVerified ? 'Да' : 'Нет'}</td>
                  <td>{formatBan(user)}</td>
                  <td>{new Date(user.createdAt).toLocaleString()}</td>
                  <td>
                    {isAdmin ? (
                      <span className="admin-users-disabled">Защищено</span>
                    ) : (
                      <div className="admin-users-actions">
                        <input
                          type="number"
                          min={1}
                          className="auth-input admin-users-minutes"
                          value={minutesByUser[user.id] ?? ''}
                          placeholder="мин."
                          onFocus={() => setDefaultMinutes(user.id)}
                          onChange={(event) => {
                            const value = event.target.value;
                            setMinutesByUser((prev) => ({ ...prev, [user.id]: value }));
                          }}
                        />
                        <button className="btn" onClick={() => void handleBanForMinutes(user.id)}>Бан</button>
                        <button className="btn" onClick={() => void handlePermanentBan(user.id)}>Навсегда</button>
                        <button className="btn" onClick={() => void handleUnban(user.id)}>Снять</button>
                        <button className="profile-danger-btn" onClick={() => setDeleteTarget(user)}>Удалить</button>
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
          <Modal title="Удаление пользователя" onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning="Это действие удалит пользователя и все его данные без возможности восстановления."
              context={deleteTarget.email}
              confirmLabel="Удалить"
              cancelLabel="Отмена"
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
