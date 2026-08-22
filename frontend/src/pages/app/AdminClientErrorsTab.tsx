import { useEffect, useMemo, useState } from 'react';
import { api, type AdminClientError } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import AdminPagination from '../../components/AdminPagination.js';
import { formatDateTime } from '../../utils/formatDateTime.js';

const SOURCE_LABEL_KEYS = {
  window_error: 'adminClientErrorsSourceWindow',
  unhandled_rejection: 'adminClientErrorsSourceRejection',
  react_boundary: 'adminClientErrorsSourceBoundary',
} as const;

const PAGE_SIZE = 20;

export default function AdminClientErrorsTab() {
  const { t } = useT();

  const [errors, setErrors] = useState<AdminClientError[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showResolved, setShowResolved] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [page, setPage] = useState(0);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.admin.listClientErrors();
      setErrors(res.errors);
      setPage(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminClientErrorsLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    setPage(0);
  }, [showResolved]);

  const visibleErrors = useMemo(
    () => errors.filter((e) => showResolved || !e.resolved),
    [errors, showResolved],
  );
  const openCount = useMemo(() => errors.filter((e) => !e.resolved).length, [errors]);

  const pageCount = Math.max(1, Math.ceil(visibleErrors.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageErrors = useMemo(
    () => visibleErrors.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE),
    [visibleErrors, currentPage],
  );

  const handleToggleResolved = async (item: AdminClientError) => {
    setBusyId(item.id);
    setError('');
    try {
      await api.admin.resolveClientError(item.id, !item.resolved);
      setErrors((prev) => prev.map((e) => (e.id === item.id ? { ...e, resolved: !item.resolved } : e)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminClientErrorsUpdateFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: AdminClientError) => {
    setBusyId(item.id);
    setError('');
    try {
      await api.admin.deleteClientError(item.id);
      setErrors((prev) => prev.filter((e) => e.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminClientErrorsUpdateFailed'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <TabContentBlock
      label="adminClientErrorsTitle"
      loading={loading}
      noData={visibleErrors.length === 0 && t('adminClientErrorsNoItems')}
      onClickButton={() => void load()}
      buttonLabel="adminClientErrorsRefresh"
      description={
        <span className="sb-row" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{t('adminClientErrorsOpenCount')}: {openCount}</span>
          <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
            {t('adminClientErrorsShowResolved')}
          </label>
        </span>
      }
      error={error}
    >
      <div className="admin-users-table-wrap">
        <table className="admin-users-table">
          <thead>
            <tr>
              <th>{t('adminClientErrorsMessage')}</th>
              <th>{t('adminClientErrorsSource')}</th>
              <th>{t('adminClientErrorsUrl')}</th>
              <th>{t('adminClientErrorsOccurrences')}</th>
              <th>{t('adminClientErrorsFirstSeen')}</th>
              <th>{t('adminClientErrorsLastSeen')}</th>
              <th>{t('adminUsersActions')}</th>
            </tr>
          </thead>
          <tbody>
            {pageErrors.map((item) => (
              <tr key={item.id} style={item.resolved ? { opacity: 0.55 } : undefined}>
                <td title={item.stack ?? item.message} style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.message}
                </td>
                <td>{t(SOURCE_LABEL_KEYS[item.source])}</td>
                <td title={item.url} style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.url}
                </td>
                <td>{item.occurrenceCount}</td>
                <td>{formatDateTime(item.firstSeenAt)}</td>
                <td>{formatDateTime(item.lastSeenAt)}</td>
                <td>
                  <div className="admin-users-actions">
                    <button className="btn" disabled={busyId === item.id} onClick={() => void handleToggleResolved(item)}>
                      {item.resolved ? t('adminClientErrorsReopen') : t('adminClientErrorsResolve')}
                    </button>
                    <button className="profile-danger-btn" disabled={busyId === item.id} onClick={() => void handleDelete(item)}>
                      {t('adminUsersDeleteBtn')}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AdminPagination page={currentPage} pageCount={pageCount} onChange={setPage} />
    </TabContentBlock>
  );
}
