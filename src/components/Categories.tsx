import { useState } from 'preact/hooks';
import { table, save, remove } from '../data/db';
import { useLive } from '../lib/hooks';
import { Button, Drawer, Empty, confirmDialog, toast } from './ui';
import { ColorPicker, COLORS } from './Form';

/** Create, rename, recolour and delete user categories for one scope. */
export function CategoryManager({ scope, title = 'Categories', onClose, usage }: { scope: string; title?: string; onClose: () => void; usage?: (id: string) => Promise<number> }) {
  const cats = useLive(() => table('categories').where('scope').equals(scope).sortBy('name'), [scope]) || [];
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const add = async (e: Event) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    if (cats.some((c) => c.name.toLowerCase() === n.toLowerCase())) return toast('A category with that name already exists.', { kind: 'error' });
    await save('categories', { scope, name: n, color });
    setName('');
    setColor(COLORS[(cats.length + 1) % COLORS.length]);
  };
  return (
    <Drawer title={title} onClose={onClose}>
      <form class="stack-sm card card--sunk" onSubmit={add}>
        <div class="field"><label for="cat-name">New category</label><input id="cat-name" class="input" value={name} placeholder="Name" onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
        <ColorPicker value={color} onChange={setColor} />
        <div><Button type="submit" variant="primary" size="sm" icon="plus">Add category</Button></div>
      </form>
      <div class="divider" />
      {!cats.length ? <Empty small title="No categories yet" text="Categories are entirely yours — create the ones that fit how you think." /> : (
        <div class="list">
          {cats.map((c) => (
            <div class="row" style={{ flexWrap: 'wrap' }}>
              <input class="input grow" style={{ minWidth: 160 }} aria-label="Category name" value={c.name} onChange={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) save('categories', { id: c.id, name: v }); }} />
              <ColorPicker value={c.color} onChange={(v) => save('categories', { id: c.id, color: v })} />
              <Button size="sm" variant="quiet" iconOnly icon="trash" label={`Delete ${c.name}`} onClick={async () => {
                const used = usage ? await usage(c.id) : 0;
                if (!(await confirmDialog({ title: `Delete “${c.name}”?`, message: used ? `${used} item(s) use this category. They will be kept, just without a category.` : 'This cannot be undone.', confirm: 'Delete', danger: true }))) return;
                await remove('categories', c.id);
              }} />
            </div>
          ))}
        </div>
      )}
    </Drawer>
  );
}

export function useCategories(scope: string) {
  return useLive(() => table('categories').where('scope').equals(scope).sortBy('name'), [scope]) || [];
}
