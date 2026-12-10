import { Store } from 'lucide-react';
import { usePublishToMarketplace } from './usePublishToMarketplace';
import type { PublishTarget } from './usePublishToMarketplace';

type PublishToMarketplaceButtonProps = PublishTarget & {
  /** `icon` matches the Products row actions on a phone, `small` the Inventory ones. */
  variant?: 'icon' | 'small';
};

/**
 * Publishes one product to the marketplace without leaving Products or
 * Inventory.
 *
 * It renders nothing at all unless this company has a *connected* marketplace.
 * That is a deliberate departure from the marketplace pages, which always
 * render and explain themselves: a row action is not a destination, and a
 * button that only ever opens a "you are not connected" message is noise on
 * every row of a page most users reach for other reasons. The nav group and
 * the dashboard card are where an unconnected company is told the feature
 * exists.
 */
export default function PublishToMarketplaceButton({
  variant = 'icon',
  ...target
}: PublishToMarketplaceButtonProps) {
  const publish = usePublishToMarketplace(target);

  if (!publish.available) return null;

  const className =
    variant === 'small' ? 'button button--ghost button--small' : 'button button--ghost button--icon';
  const style = variant === 'small' ? { padding: '4px 8px' } : undefined;
  const iconSize = variant === 'small' ? 15 : 16;

  return (
    <>
      <button
        type="button"
        className={className}
        style={style}
        onClick={publish.openForm}
        disabled={publish.disabled}
        title={publish.label}
        aria-label={publish.label}
      >
        <Store size={iconSize} />
      </button>
      {publish.dialogs}
    </>
  );
}
