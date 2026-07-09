import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { api, type AdminFontLicenseType, type CustomFontEntry } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import { ensureFont } from '../../visualizer/fontLoader.js';
import TabContentBlock from '../../components/TabContentBlock.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

const LICENSE_TYPES: AdminFontLicenseType[] = ['ofl', 'apache2', 'ufl', 'cc0'];
const FONT_UPLOAD_ACCEPT = '.ttf,.otf,.woff,.woff2';
const FONT_PREVIEW_TEXT = 'The quick brown fox jumps over the lazy dog. Съешь же ещё этих мягких французских булок, да выпей чаю. 0123456789';

export default function AdminFontsTab() {
  const { t } = useT();
  const [fonts, setFonts] = useState<CustomFontEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [licenseType, setLicenseType] = useState<AdminFontLicenseType>('ofl');
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CustomFontEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      // .library only — this endpoint never returns other users' private fonts.
      const res = await api.fonts.list();
      setFonts(res.library);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminFontsLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    for (const font of fonts) ensureFont(font.family);
  }, [fonts]);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await api.fonts.uploadAdmin(file, licenseType);
      setFonts(prev => [...prev, uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminFontsUploadFailed'));
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.fonts.deleteAdmin(deleteTarget.id);
      setFonts(prev => prev.filter(f => f.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminFontsDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <TabContentBlock
      label="adminFontsTitle"
      loading={loading}
      noData={fonts.length === 0 && t('adminFontsNoItems')}
      onClickButton={() => void load()}
      buttonLabel="adminFontsRefresh"
      // Rendered unconditionally by TabContentBlock (unlike children), so the upload
      // form stays visible even when the library is empty and noData would otherwise
      // replace the whole content area with a placeholder.
      description={
        <>
          <span>{t('adminFontsTotal')}: {fonts.length}</span>
          <br />
          <span className="sb-row" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
            <select
              className="sb-inline-select"
              value={licenseType}
              onChange={e => setLicenseType(e.target.value as AdminFontLicenseType)}
            >
              {LICENSE_TYPES.map(lt => (
                <option key={lt} value={lt}>{t(`adminFontsLicense_${lt}` as const)}</option>
              ))}
            </select>
            <button
              className="btn"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} />
              {uploading ? t('fontUploading') : t('adminFontsUpload')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={FONT_UPLOAD_ACCEPT}
              style={{ display: 'none' }}
              onChange={e => { void handleFileSelected(e.target.files?.[0]); e.target.value = ''; }}
            />
          </span>
        </>
      }
      error={error}
    >
      <div className="dashboard-grid">
        {fonts.map(font => (
          <article key={font.id} className="project-card admin-template-card">
            <div className="project-card-thumb admin-template-thumb-empty admin-fonts-preview" style={{ fontFamily: font.family }}>
              {FONT_PREVIEW_TEXT}
            </div>
            <div className="project-card-body">
              <div className="project-card-name" title={font.label}>{font.label}</div>
              <div className="project-card-meta">
                <span>{t('adminFontsDeclaredLicense')}: {t(`adminFontsLicense_${font.licenseType ?? 'ofl'}` as const)}</span>
              </div>
              <div className="project-card-meta admin-fonts-detected-license" title={font.detectedLicense ?? ''}>
                <span>
                  {t('adminFontsDetectedLicense')}: {font.detectedLicense
                    ? font.detectedLicense
                    : t('adminFontsDetectedLicenseNone')}
                </span>
              </div>
              {font.detectedLicenseUrl && (
                <div className="project-card-meta">
                  <a href={font.detectedLicenseUrl} target="_blank" rel="noreferrer noopener">
                    {font.detectedLicenseUrl}
                  </a>
                </div>
              )}
            </div>
            <div className="project-card-footer">
              <div className="project-card-actions">
                <button
                  className="project-card-delete btn-icon"
                  title={t('adminFontsDeleteTitle')}
                  onClick={() => setDeleteTarget(font)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {deleteTarget && (
        <Suspense fallback={null}>
          <Modal title={t('adminFontsDeleteTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('adminFontsDeleteWarning')}
              context={deleteTarget.label}
              confirmLabel={t('adminFontsDeleteConfirm')}
              cancelLabel={t('cancel')}
              confirmDisabled={deleting}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={() => void handleDeleteConfirm()}
            />
          </Modal>
        </Suspense>
      )}
    </TabContentBlock>
  );
}
