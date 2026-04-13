import { TranslationKey, useT } from "../i18n";
import Loader from "./Loader";

type TabContentBlockProps = {
    label: TranslationKey;
    children: React.ReactNode;
    loading?: boolean;
    noData?: boolean | React.ReactNode;
    description?: string | React.ReactNode;
};

export default function TabContentBlock(
    {
        label,
        children,
        loading = false,
        noData = false,
        description,
    }: TabContentBlockProps
) {
    const { t } = useT();

    return (
        <div className="tab-content-block">
            <div className="tab-content-block-header">
                <h1 className="tab-content-block-title">{t(label)}</h1>
            </div>
            {description && <p className="tab-content-block-description">{description}</p>}
            {(loading || !!noData) ?
                <div className="tab-content-block-empty">
                    {loading ? (
                        <Loader label={t('loading')} />
                    ) : noData}
                </div>
                : children
            }
        </div>
    );
}