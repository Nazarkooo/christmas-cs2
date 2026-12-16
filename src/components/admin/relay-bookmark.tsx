'use client';
// Draggable bookmark that starts the FastCup → site live-score relay for one match.
// React refuses javascript: URLs in JSX, so the href is set on the DOM node after mount.
import { useEffect, useRef, useState } from 'react';
import { Copy, Radio } from 'lucide-react';
import { useToast } from '../providers';

export function RelayBookmark({ matchId, token, label, copyLabel, copied }: { matchId: string; token: string; label: string; copyLabel: string; copied: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const toast = useToast();
  const [code, setCode] = useState('');
  useEffect(() => {
    const src = `${location.origin}/live-relay.js?m=${encodeURIComponent(matchId)}&t=${encodeURIComponent(token)}`;
    const js = `(function(){var s=document.createElement('script');s.src='${src}&v='+Date.now();document.body.appendChild(s)})()`;
    setCode(js);
    ref.current?.setAttribute('href', `javascript:${js}`);
  }, [matchId, token]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a ref={ref} onClick={(e) => e.preventDefault()} draggable className="inline-flex h-9 cursor-grab items-center gap-2 rounded-[10px] border border-gold/60 bg-gold/10 px-3 text-sm font-semibold text-gold">
        <Radio className="size-4" />{label}
      </a>
      <button type="button" onClick={() => { navigator.clipboard.writeText(code).then(() => toast('ok', copied)); }} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-frost/15 px-3 text-xs text-mute hover:text-snow">
        <Copy className="size-3.5" />{copyLabel}
      </button>
    </div>
  );
}
