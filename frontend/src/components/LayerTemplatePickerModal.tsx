import { useEffect, useMemo, useState } from 'react';
import { api, type LayerTemplateSummary, type ProjectSummary } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';
import { useToast } from './Toast.js';
import Loader from './Loader.js';
import Modal from './Modal.js';
import DangerConfirmContent from './DangerConfirmContent.js';
import VisualPickerModal, { type PickerPreviewData, type PickerTab } from './VisualPickerModal.js';

interface CompositionEntry {
  id: string;
  kind: 'template' | 'composition';
}

/** Picker item key — `template:<id>` / `composition:<id>` match `CompositionEntry.kind` exactly. */
type CompositionKey = `template:${string}` | `composition:${string}`;

function parseCompositionKey(item: CompositionKey): CompositionEntry {
  const sep = item.indexOf(':');
  return { kind: item.slice(0, sep) as CompositionEntry['kind'], id: item.slice(sep + 1) };
}

const COMPOSITIONS_TAB_KEY = '__myCompositions';
const TEMPLATES_TAB_KEY = '__commonCompositions';
// Every item here renders a static thumbnail (see below) — VisualPickerModal still requires a
// paletteName/audioBias even though neither is ever actually used for a static card.
const UNUSED_PREVIEW_PALETTE = 'neon';
const UNUSED_ICON = '';
const UNUSED_BIAS = { bassBoost: 1, trebleBoost: 1, speed: 1 };

interface Props {
  onSelect: (entry: CompositionEntry) => Promise<void> | void;
  onClose: () => void;
}

export default function LayerTemplatePickerModal({ onSelect, onClose }: Props) {
  const { t, lang } = useT();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<LayerTemplateSummary[]>([]);
  const [compositions, setCompositions] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<LayerTemplateSummary | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const canDelete = user?.role === 'admin';

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    Promise.all([
      api.layerTemplates.list(),
      user ? api.projects.listCompositions() : Promise.resolve([]),
    ])
      .then(([templateItems, compositionItems]) => {
        if (cancelled) return;
        setTemplates(templateItems);
        setCompositions(compositionItems);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [user]);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    try {
      await api.layerTemplates.delete(deleteTarget.id);
      setTemplates(prev => prev.filter(template => template.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch {
      showToast(t('layerTemplateDeleteFailed'), 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const previewData = useMemo<PickerPreviewData<CompositionKey>>(() => {
    const entries = [
      ...compositions.map((p) => [`composition:${p.id}` as const, {
        label: { en: p.name, ru: p.name },
        icon: UNUSED_ICON,
        audioBias: UNUSED_BIAS,
      }] as const),
      ...templates.map((tpl) => [`template:${tpl.id}` as const, {
        label: { en: tpl.name, ru: tpl.name },
        icon: UNUSED_ICON,
        audioBias: UNUSED_BIAS,
      }] as const),
    ];
    return Object.fromEntries(entries) as PickerPreviewData<CompositionKey>;
  }, [compositions, templates]);

  const emptyState = (specificEmptyLabel: string) => (
    loading ? <Loader compact label={t('loading')} />
      : error ? t('layerTemplateLoadFailed')
      : specificEmptyLabel
  );

  const tabs = useMemo<PickerTab<CompositionKey>[]>(() => {
    const list: PickerTab<CompositionKey>[] = [];
    if (user) {
      list.push({
        key: COMPOSITIONS_TAB_KEY,
        label: t('myCompositions'),
        items: compositions.map((p) => `composition:${p.id}` as const),
        emptyState: emptyState(t('noLayerTemplates')),
      });
    }
    list.push({
      key: TEMPLATES_TAB_KEY,
      label: t('commonCompositions'),
      items: templates.map((tpl) => `template:${tpl.id}` as const),
      emptyState: emptyState(t('noLayerTemplates')),
    });
    return list;
  }, [user, compositions, templates, loading, error, t]);

  return (
    <>
      <VisualPickerModal
        title={t('chooseLayerTemplate')}
        paletteName={UNUSED_PREVIEW_PALETTE}
        tabs={tabs}
        defaultTabKey={user ? COMPOSITIONS_TAB_KEY : TEMPLATES_TAB_KEY}
        onSelect={(item) => { void onSelect(parseCompositionKey(item)); }}
        onClose={onClose}
        previewData={previewData}
        lang={lang}
        createRenderer={() => ({ draw: () => {} })}
        isStaticThumbnailItem={() => true}
        getThumbnailUrl={(item) => {
          const { kind, id } = parseCompositionKey(item);
          return kind === 'composition'
            ? compositions.find((p) => p.id === id)?.thumbnailUrl
            : templates.find((tpl) => tpl.id === id)?.thumbnailUrl;
        }}
        getHoverVideoUrl={(item) => {
          const { kind, id } = parseCompositionKey(item);
          return kind === 'composition'
            ? compositions.find((p) => p.id === id)?.previewClipUrl
            : templates.find((tpl) => tpl.id === id)?.previewClipUrl;
        }}
        getDeleteAction={(item) => {
          const { kind, id } = parseCompositionKey(item);
          if (!canDelete || kind !== 'template') return undefined;
          const template = templates.find((tpl) => tpl.id === id);
          if (!template) return undefined;
          return {
            onDelete: () => setDeleteTarget(template),
            title: t('deleteLayerTemplateTitle'),
            disabled: deletingId === template.id,
          };
        }}
        searchPlaceholder={t('pickerSearchPlaceholder')}
        searchNoResultsLabel={t('pickerSearchNoResults')}
      />
      {deleteTarget && (
        <Modal title={t('deleteLayerTemplateTitle')} onClose={() => setDeleteTarget(null)}>
          <DangerConfirmContent
            warning={t('deleteLayerTemplateWarning')}
            context={deleteTarget.name}
            confirmLabel={t('deleteLayerTemplateConfirm')}
            cancelLabel={t('cancel')}
            confirmDisabled={deletingId === deleteTarget.id}
            onCancel={() => setDeleteTarget(null)}
            onConfirm={() => void handleDeleteConfirm()}
          />
        </Modal>
      )}
    </>
  );
}
