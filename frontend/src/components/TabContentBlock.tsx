import { TranslationKey, useT } from "../i18n";
import Loader from "./Loader";

type TabContentBlockProps = {
    label?: TranslationKey;
    children: React.ReactNode;
    loading?: boolean;
    noData?: boolean | React.ReactNode;
    description?: string | React.ReactNode;
    onClickButton?: () => void;
    buttonLabel?: TranslationKey;
    buttonDisabled?: boolean;
    error?: string
};

export default function TabContentBlock(
    {
        label,
        children,
        loading = false,
        noData = false,
        description,
        onClickButton,
        buttonLabel,
        buttonDisabled = false,
        error
    }: TabContentBlockProps
) {
    const { t } = useT();

    return (
        <div className="tab-content-block">
            <div className="tab-content-block-header">
                {label && <h1 className="tab-content-block-title">{t(label)}</h1>}
                {
                    (onClickButton && buttonLabel) && <button
                        className="btn"
                        onClick={onClickButton}
                        disabled={buttonDisabled}
                    >
                        {t(buttonLabel)}
                    </button>
                }
            </div>
            {
                description && <p className="tab-content-block-description">
                    {description}
                </p>
            }
            {
                error && <div className="auth-error">{error}</div>
            }
            {
                (loading || !!noData) ?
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
