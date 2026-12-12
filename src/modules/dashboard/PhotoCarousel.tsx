import { useEffect, useState } from 'preact/hooks';
import { table, save, remove, type Row } from '../../data/db';
import { storeFile, shrinkImage, releaseFile } from '../../data/files';
import { useLive } from '../../lib/hooks';
import { Button, Drawer, errorToast, toast, confirmDialog } from '../../components/ui';
import { FileImage, FileThumb } from '../../components/Files';
import { Icon } from '../../components/Icon';
import { fmtDate } from '../../domain/format';
import { prefs } from '../../data/prefs';

/** Personal photo carousel: the user's own photos only, stored in IndexedDB. */
export function PhotoCarousel() {
  const photos = useLive(() => table('photos').orderBy('order').toArray(), []) || [];
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [managing, setManaging] = useState(false);
  const [busy, setBusy] = useState(false);
  const reduced = prefs.value.motion === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const n = photos.length;
  useEffect(() => { if (i >= n) setI(0); }, [n]);
  useEffect(() => {
    if (!playing || n < 2) return;
    const id = setInterval(() => setI((x) => (x + 1) % n), 7000);
    return () => clearInterval(id);
  }, [playing, n]);

  const add = async (files: File[]) => {
    setBusy(true);
    let order = photos.length ? Math.max(...photos.map((p) => p.order || 0)) + 1 : 0;
    try {
      for (const f of files.filter((f) => f.type.startsWith('image/'))) {
        const fileId = await storeFile(await shrinkImage(f));
        await save('photos', { fileId, caption: '', date: '', order: order++ });
      }
      toast(files.length > 1 ? 'Photos added' : 'Photo added');
    } catch (e) { errorToast(e, 'Could not add photo'); }
    setBusy(false);
  };
  const picker = (
    <label class="btn btn--sm" style={{ cursor: 'pointer' }}>
      <Icon name="plus" />{busy ? 'Adding…' : 'Add photos'}
      <input type="file" accept="image/*" multiple class="sr-only" onChange={(e) => { const fs = [...((e.target as HTMLInputElement).files || [])]; (e.target as HTMLInputElement).value = ''; fs.length && add(fs); }} />
    </label>
  );

  const cur = photos[i];
  return (
    <section class="carousel card" aria-roledescription="carousel" aria-label="Your photos">
      {!n ? (
        <div class="carousel__empty">
          <Icon name="image" size={30} />
          <div class="serif" style={{ fontSize: 'var(--fs-lg)' }}>Your photos live here</div>
          <p class="small muted" style={{ maxWidth: 260, textAlign: 'center' }}>Add pictures that mean something to you. They stay on this device.</p>
          {picker}
        </div>
      ) : (
        <>
          <div class="carousel__stage">
            {photos.map((p, idx) => (
              <div class={'carousel__slide' + (idx === i ? ' on' : '')} aria-hidden={idx !== i} style={reduced ? { transition: 'none' } : undefined}>
                {Math.abs(idx - i) <= 1 || (i === n - 1 && idx === 0) || (i === 0 && idx === n - 1) ? <FileImage id={p.fileId} alt={p.caption || 'Personal photo'} class="carousel__img" /> : null}
              </div>
            ))}
            {(cur?.caption || cur?.date) && (
              <div class="carousel__caption">{cur.caption}{cur.caption && cur.date ? ' · ' : ''}{cur.date && fmtDate(cur.date)}</div>
            )}
          </div>
          <div class="carousel__controls">
            <Button size="sm" variant="quiet" iconOnly icon="chevL" label="Previous photo" disabled={n < 2} onClick={() => setI((i - 1 + n) % n)} />
            <Button size="sm" variant="quiet" iconOnly icon={playing ? 'pause' : 'play'} label={playing ? 'Pause slideshow' : 'Play slideshow'} disabled={n < 2} onClick={() => setPlaying(!playing)} />
            <Button size="sm" variant="quiet" iconOnly icon="chevR" label="Next photo" disabled={n < 2} onClick={() => setI((i + 1) % n)} />
            <span class="xs muted num" aria-live="polite">{i + 1} / {n}</span>
            <span class="grow" />
            <Button size="sm" variant="quiet" icon="edit" onClick={() => setManaging(true)}>Manage</Button>
          </div>
        </>
      )}
      {managing && <ManagePhotos photos={photos} onClose={() => setManaging(false)} picker={picker} />}
    </section>
  );
}

function ManagePhotos({ photos, onClose, picker }: { photos: Row[]; onClose: () => void; picker: any }) {
  const move = async (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= photos.length) return;
    const a = photos[idx], b = photos[j];
    await save('photos', { id: a.id, order: b.order });
    await save('photos', { id: b.id, order: a.order });
  };
  return (
    <Drawer title="Manage photos" onClose={onClose} foot={<><span />{picker}</>}>
      {!photos.length && <p class="muted">No photos yet.</p>}
      <div class="list">
        {photos.map((p, idx) => (
          <div class="row" style={{ alignItems: 'flex-start' }}>
            <FileThumb id={p.fileId} size={76} />
            <div class="grow stack-sm">
              <input class="input" placeholder="Caption (optional)" aria-label="Caption" value={p.caption || ''} onChange={(e) => save('photos', { id: p.id, caption: (e.target as HTMLInputElement).value })} />
              <input class="input" type="date" aria-label="Date (optional)" value={p.date || ''} onChange={(e) => save('photos', { id: p.id, date: (e.target as HTMLInputElement).value })} />
            </div>
            <div class="stack-sm" style={{ gap: 2 }}>
              <Button size="sm" variant="quiet" iconOnly icon="arrowUp" label="Move earlier" disabled={idx === 0} onClick={() => move(idx, -1)} />
              <Button size="sm" variant="quiet" iconOnly icon="arrowDown" label="Move later" disabled={idx === photos.length - 1} onClick={() => move(idx, 1)} />
              <Button size="sm" variant="quiet" iconOnly icon="trash" label="Remove photo" onClick={async () => {
                if (!(await confirmDialog({ title: 'Remove this photo?', message: 'It will be deleted from VEDA on this device.', confirm: 'Remove', danger: true }))) return;
                await remove('photos', p.id);
                await releaseFile(p.fileId);
              }} />
            </div>
          </div>
        ))}
      </div>
    </Drawer>
  );
}
