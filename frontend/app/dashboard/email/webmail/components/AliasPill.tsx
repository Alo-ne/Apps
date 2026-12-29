import { colorOf } from "@/lib/webmail/aliases";

export default function AliasPill({ address, isMailbox }: { address: string; isMailbox: boolean }) {
  const color = colorOf(address);
  return (
    <span
      title={address}
      className="inline-block max-w-full min-w-0 truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4"
      style={isMailbox
        ? { background: 'var(--d2-surface)', color: 'var(--d2-text-secondary)' }
        : {
            background: `color-mix(in srgb, ${color} 15%, transparent)`,
            color: `color-mix(in srgb, ${color} 65%, var(--d2-text))`,
          }}
    >
      {address}
    </span>
  );
}
