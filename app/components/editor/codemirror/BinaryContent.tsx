import { useT } from '~/lib/i18n';

export function BinaryContent() {
  const t = useT();

  return (
    <div className="flex items-center justify-center absolute inset-0 z-10 text-sm bg-bolt-elements-background-depth-2 text-bolt-elements-textPrimary">
      {t('File format cannot be displayed.')}
    </div>
  );
}
