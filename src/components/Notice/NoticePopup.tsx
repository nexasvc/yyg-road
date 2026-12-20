import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, X, ArrowUpRight } from 'lucide-react';
import { activeNotice, koreanDate, safeNoticeLink, noticeImageUrl, type Notice } from '../../lib/notices';

const storageKey = (id: string) => `yyg-road:notice:${id}:hidden-date`;

export default function NoticePopup() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [now, setNow] = useState(Date.now);
  const [dismissed, setDismissed] = useState(false);
  const [hideToday, setHideToday] = useState(false);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ src: string; ratio: number } | null>(null);
  const [storageVersion, setStorageVersion] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetch(`${import.meta.env.BASE_URL}data/notices.json`, { cache: 'no-store', signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('Notice data unavailable'); return response.json(); })
      .then(data => { if (Array.isArray(data.notices)) setNotices(data.notices); })
      .catch(error => { if (error.name !== 'AbortError') console.warn('공지 데이터를 불러오지 못했습니다.', error); });
    void load();
    const timer = window.setInterval(() => { setNow(Date.now()); void load(); }, 30000);
    const refresh = () => { setNow(Date.now()); setStorageVersion(v => v + 1); };
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('storage', refresh); };
  }, []);

  void storageVersion;
  const notice = dismissed ? undefined : activeNotice(notices, now, id => {
    try { return localStorage.getItem(storageKey(id)) === koreanDate(now); }
    catch { return false; }
  });
  const noticeId = notice?.id;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !noticeId) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    closeRef.current?.focus();
    setHideToday(false);
    return () => { dialog.close(); previousFocus?.focus(); };
  }, [noticeId]);

  const close = () => {
    if (notice?.allow_hide_today && hideToday) {
      try { localStorage.setItem(storageKey(notice.id), koreanDate(Date.now())); }
      catch { /* Closing remains available when browser storage is disabled. */ }
    }
    setDismissed(true);
  };

  if (!notice) return null;
  const link = safeNoticeLink(notice.link_url);
  const isImage = notice.content_type === 'IMAGE';
  const imageSrc = noticeImageUrl(notice.image_url || '', import.meta.env.BASE_URL);
  const imageHeight = `calc(85dvh - ${link ? '13rem' : '7rem'})`;
  // Shrink the dialog together with the image when viewport height limits its size.
  const imageWidth = isImage && imageSize?.src === imageSrc
    ? `min(calc(100vw - 2rem), 32rem, calc((85dvh - ${link ? '13rem' : '7rem'}) * ${imageSize.ratio}))`
    : undefined;
  return createPortal(
    <dialog ref={dialogRef} aria-labelledby="notice-title" aria-describedby={isImage ? undefined : 'notice-content'}
      style={{ width: imageWidth }}
      onCancel={event => { event.preventDefault(); close(); }}
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-lg max-h-[85dvh] overflow-hidden rounded-3xl border-0 bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-gray-950/50 backdrop:backdrop-blur-sm">
      <div className="flex max-h-[85dvh] flex-col">
        <header className={isImage ? 'relative z-10' : 'flex shrink-0 items-start gap-3 border-b border-gray-100 px-6 py-5'}>
          {!isImage && <span className="rounded-xl bg-brand-primary/10 p-2 text-brand-primary"><Bell size={22} /></span>}
          <div className={isImage ? 'sr-only' : 'min-w-0 flex-1'}>
            <p className="mb-1 text-xs font-bold text-brand-primary">공지사항</p>
            <h2 id="notice-title" className="break-words text-lg font-bold">{notice.title}</h2>
          </div>
          <button ref={closeRef} onClick={close} aria-label="공지 닫기" className={`${isImage ? 'absolute right-3 top-3 bg-white/95 shadow-md' : ''} rounded-full p-2 text-gray-500 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-brand-primary`}><X size={22} /></button>
        </header>
        <div className={`min-h-0 ${isImage ? 'overflow-hidden' : 'overflow-y-auto px-6 py-6'}`}>
          {isImage ? (
            imageSrc && failedImage !== imageSrc ? <img src={imageSrc} alt={notice.image_alt || notice.content || notice.title} onLoad={event => { const image = event.currentTarget; if (image.naturalHeight > 0) setImageSize({ src: imageSrc, ratio: image.naturalWidth / image.naturalHeight }); }} onError={() => setFailedImage(imageSrc)} className="block h-auto w-full object-contain" style={{ maxHeight: imageHeight }} /> :
              <div role="status" className="whitespace-pre-wrap break-words p-6 text-sm leading-7 text-gray-600">이미지를 불러오지 못했습니다.{`\n${notice.content || notice.image_alt || notice.title}`}</div>
          ) : <p id="notice-content" className="whitespace-pre-wrap break-words text-sm leading-7 text-gray-600">{notice.content}</p>}
          {link && <div className={isImage ? 'px-6 pb-6' : ''}><a href={link} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand-primary px-4 py-3 text-sm font-bold text-white">{notice.link_text || '자세히 보기'}<ArrowUpRight size={16} /></a></div>}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-t border-gray-100 bg-gray-50 px-6 py-4">
          {notice.allow_hide_today && <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={hideToday} onChange={event => setHideToday(event.target.checked)} className="h-4 w-4 accent-brand-primary" />오늘 하루 열지 않음</label>}
          <button onClick={close} className="ml-auto rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-gray-700">닫기</button>
        </footer>
      </div>
    </dialog>, document.body
  );
}
