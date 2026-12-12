import { useEffect, useState } from 'preact/hooks';
import { table, save, remove, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, navigate } from '../../lib/router';
import { uiGet, uiSet } from '../../data/prefs';
import { Button, Card, Empty, PageHead, Tabs, Menu, confirmDialog, toast } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { Collection, Status } from '../../components/Collection';
import { FileImage } from '../../components/Files';
import { Projects } from '../tasks/Projects';
import { fmtDate, fmtShort, fmtTime, relDay } from '../../domain/format';
import { todayKey } from '../../domain/dates';
import { moduleName } from '../../app/registry';
import { releaseFile } from '../../data/files';

type Sub = 'overview' | 'team' | 'projects' | 'partners' | 'outreach' | 'meetings' | 'updates';
const SUBS: { id: Sub; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'team', label: 'Team' }, { id: 'projects', label: 'Projects' }, { id: 'partners', label: 'Partners' },
  { id: 'outreach', label: 'Outreach' }, { id: 'meetings', label: 'Meetings & events' }, { id: 'updates', label: 'Announcements & impact' },
];

const orgFields: Field[] = [
  { key: 'name', label: 'Organization name', type: 'text', required: true, span: 2 },
  { key: 'tagline', label: 'Tagline (optional)', type: 'text', span: 2 },
  { key: 'logoId', label: 'Logo', type: 'image' },
  { key: 'color', label: 'Brand colour', type: 'color' },
  { key: 'description', label: 'Description', type: 'textarea' },
  { key: 'website', label: 'Website', type: 'text' },
  { key: 'email', label: 'Contact email', type: 'text' },
  { key: 'founded', label: 'Founded', type: 'date' },
  { key: 'location', label: 'Location', type: 'text' },
  { key: 'info', label: 'Other information', type: 'textarea' },
];

export default function Org() {
  const r = useRoute();
  const orgs = useLive(() => table('orgs').toArray(), []);
  const [orgId, setOrgId] = useState<string>(uiGet('orgId', ''));
  const [editingOrg, setEditingOrg] = useState<Partial<Row> | null>(null);
  const sub = (SUBS.find((s) => s.id === r.parts[1])?.id || 'overview') as Sub;
  useEffect(() => { if (orgs && orgs.length && !orgs.some((o) => o.id === orgId)) setOrgId(orgs[0].id); }, [orgs]);
  useEffect(() => uiSet('orgId', orgId), [orgId]);
  if (!orgs) return null;
  const org = orgs.find((o) => o.id === orgId);

  if (!orgs.length) return (
    <div>
      <PageHead title={moduleName('org')} />
      <Card><Empty icon="org" title="Set up your organization" text="Organization HQ works for any club, team, nonprofit, student initiative or personal project. Everything here is created by you." action={<Button variant="primary" onClick={() => setEditingOrg({})}>Create an organization</Button>} /></Card>
      {editingOrg && <RecordDrawer tableName="orgs" title="New organization" fields={orgFields} initial={editingOrg} onClose={() => setEditingOrg(null)} onSaved={(o) => setOrgId(o.id)} />}
    </div>
  );

  return (
    <div>
      <PageHead title={org?.name || moduleName('org')} sub={org?.tagline}>
        {orgs.length > 1 && <select class="select" style={{ width: 'auto' }} aria-label="Organization" value={orgId} onChange={(e) => setOrgId((e.target as HTMLSelectElement).value)}>{orgs.map((o) => <option value={o.id}>{o.name}</option>)}</select>}
        <Menu label="Organization options" items={[
          { label: 'Edit profile', icon: 'edit', run: () => setEditingOrg(org!) },
          { label: 'Add another organization', icon: 'plus', run: () => setEditingOrg({}) },
        ]} />
      </PageHead>
      <Tabs tabs={SUBS} value={sub} onChange={(v) => navigate(v === 'overview' ? 'org' : `org/${v}`)} label="Organization sections" />
      {org && <OrgSection sub={sub} org={org} onEdit={() => setEditingOrg(org)} />}
      {editingOrg && <RecordDrawer tableName="orgs" title={editingOrg.id ? 'Edit organization' : 'New organization'} fields={orgFields} initial={editingOrg} onClose={() => setEditingOrg(null)} onSaved={(o) => setOrgId(o.id)}
        beforeDelete={async (o) => {
          const ok = await confirmDialog({ title: `Delete “${o.name}” and everything in it?`, message: 'Members, partners, outreach, meetings, updates and its projects are permanently deleted. To keep the data but hide it, turn the module off in Settings instead.', confirm: 'Delete organization', danger: true, typeToConfirm: o.name });
          if (ok) {
            for (const t of ['members', 'partners', 'outreach', 'meetings', 'orgUpdates', 'projects'] as const) {
              const rows = await table(t).filter((x) => x.orgId === o.id).toArray();
              for (const x of rows) await remove(t, x.id);
            }
            await releaseFile(o.logoId);
          }
          return ok;
        }} />}
    </div>
  );
}

function OrgSection({ sub, org, onEdit }: { sub: Sub; org: Row; onEdit: () => void }) {
  const mine = (x: Row) => x.orgId === org.id;
  const d = { orgId: org.id };
  switch (sub) {
    case 'overview': return <Overview org={org} onEdit={onEdit} />;
    case 'projects': return <Projects orgId={org.id} />;
    case 'team': return <Collection key={org.id} tableName="members" noun="member" title="Team" icon="users" filter={mine} defaults={{ ...d, status: 'active' }} searchKeys={['name', 'role', 'responsibilities', 'notes']}
      sort={(a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || a.name.localeCompare(b.name)} statusOptions={MEMBER_STATUS}
      fields={[
        { key: 'name', label: 'Name', type: 'text', required: true }, { key: 'role', label: 'Role', type: 'text' },
        { key: 'status', label: 'Status', type: 'select', options: MEMBER_STATUS, required: true }, { key: 'joined', label: 'Joined', type: 'date' },
        { key: 'responsibilities', label: 'Responsibilities', type: 'textarea' },
        { key: 'email', label: 'Email (optional)', type: 'text' }, { key: 'phone', label: 'Phone (optional)', type: 'text' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ]}
      columns={[{ label: 'Name', render: (x) => <b>{x.name}</b> }, { label: 'Role', render: (x) => x.role || '—' }, { label: 'Responsibilities', render: (x) => <span class="small muted">{(x.responsibilities || '').slice(0, 80)}</span>, hideSm: true }, { label: 'Status', render: (x) => <Status value={x.status} options={MEMBER_STATUS} /> }]} />;
    case 'partners': return <Collection key={org.id} tableName="partners" noun="partner" title="Partners" icon="org" filter={mine} defaults={{ ...d, status: 'prospect' }} searchKeys={['name', 'contact', 'email', 'notes', 'meetingNotes']} statusOptions={PARTNER_STATUS}
      fields={[
        { key: 'name', label: 'Partner organization', type: 'text', required: true, span: 2 }, { key: 'status', label: 'Partnership status', type: 'select', options: PARTNER_STATUS, required: true },
        { key: 'followUp', label: 'Follow-up date', type: 'date' }, { key: 'contact', label: 'Contact person', type: 'text' }, { key: 'email', label: 'Email', type: 'text' }, { key: 'phone', label: 'Phone', type: 'text' }, { key: 'website', label: 'Website', type: 'text' },
        { key: 'meetingNotes', label: 'Meeting notes', type: 'textarea' }, { key: 'notes', label: 'Other notes', type: 'textarea' },
      ]}
      columns={[{ label: 'Partner', render: (x) => <b>{x.name}</b> }, { label: 'Contact', render: (x) => x.contact || '—', hideSm: true }, { label: 'Status', render: (x) => <Status value={x.status} options={PARTNER_STATUS} /> }, { label: 'Follow-up', render: (x) => x.followUp ? <span class={x.followUp < todayKey() ? 'badge-high' : ''}>{fmtShort(x.followUp)} · {relDay(x.followUp)}</span> : '—' }]} />;
    case 'outreach': return <Collection key={org.id} tableName="outreach" noun="outreach record" title="Outreach" icon="org" filter={mine} defaults={{ ...d, status: 'contacted', date: todayKey() }} searchKeys={['organization', 'contact', 'notes']} statusOptions={OUTREACH_STATUS}
      sort={(a, b) => (b.date || '').localeCompare(a.date || '')}
      fields={[
        { key: 'organization', label: 'Organization contacted', type: 'text', required: true, span: 2 }, { key: 'contact', label: 'Contact person', type: 'text' }, { key: 'channel', label: 'How (email, call, visit…)', type: 'text' },
        { key: 'date', label: 'Contact date', type: 'date', required: true }, { key: 'status', label: 'Status', type: 'select', options: OUTREACH_STATUS, required: true },
        { key: 'followUp', label: 'Follow-up date', type: 'date' }, { key: 'notes', label: 'Notes', type: 'textarea' },
      ]}
      columns={[{ label: 'Organization', render: (x) => <b>{x.organization}</b> }, { label: 'Contacted', render: (x) => fmtDate(x.date) }, { label: 'Status', render: (x) => <Status value={x.status} options={OUTREACH_STATUS} /> }, { label: 'Follow-up', render: (x) => x.followUp ? <span class={x.followUp < todayKey() && x.status !== 'closed' ? 'badge-high' : ''}>{fmtShort(x.followUp)}</span> : '—', hideSm: true }]} />;
    case 'meetings': return <Collection key={org.id} tableName="meetings" noun="meeting" title="Meetings" icon="calendar" filter={mine} defaults={{ ...d, date: todayKey(), kind: 'meeting', attendeeIds: [], actions: [] }} searchKeys={['title', 'agenda', 'notes', 'location']}
      sort={(a, b) => (b.date || '').localeCompare(a.date || '')}
      fields={[
        { key: 'title', label: 'Title', type: 'text', required: true, span: 2 }, { key: 'kind', label: 'Type', type: 'select', required: true, options: [{ value: 'meeting', label: 'Meeting' }, { value: 'event', label: 'Event' }] },
        { key: 'location', label: 'Location', type: 'text' }, { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'time', label: 'Time', type: 'time' },
        { key: 'attendeeIds', label: 'Attendees', type: 'refs', refTable: 'members', refLabel: 'name', refFilter: (m) => m.orgId === org.id },
        { key: 'agenda', label: 'Agenda', type: 'textarea' }, { key: 'notes', label: 'Notes', type: 'textarea' },
        { key: 'actions', label: 'Action items', type: 'lines', placeholder: 'Add an action item and press Enter' },
      ]}
      columns={[{ label: 'Date', render: (x) => <span class="num">{fmtDate(x.date)}{x.time ? ' · ' + fmtTime(x.time) : ''}</span> }, { label: 'Title', render: (x) => <b>{x.title}</b> }, { label: 'Type', render: (x) => <span class="chip chip--outline">{x.kind}</span>, hideSm: true }, { label: 'Action items', render: (x) => (x.actions || []).length ? `${(x.actions || []).filter((a: any) => a.done).length}/${x.actions.length} done` : '—', hideSm: true }]} />;
    case 'updates': return <Collection key={org.id} tableName="orgUpdates" noun="update" title="Announcements & impact" icon="flag" filter={mine} defaults={{ ...d, date: todayKey(), type: 'announcement' }} searchKeys={['title', 'body']}
      sort={(a, b) => (b.date || '').localeCompare(a.date || '')}
      fields={[
        { key: 'title', label: 'Title', type: 'text', required: true, span: 2 },
        { key: 'type', label: 'Type', type: 'select', required: true, options: UPDATE_TYPES }, { key: 'date', label: 'Date', type: 'date', required: true },
        { key: 'projectId', label: 'Related project', type: 'ref', refTable: 'projects', refLabel: 'title', refFilter: (p) => p.orgId === org.id },
        { key: 'partnerId', label: 'Related partner', type: 'ref', refTable: 'partners', refLabel: 'name', refFilter: (p) => p.orgId === org.id },
        { key: 'body', label: 'Content', type: 'markdown' },
        { key: 'metrics', label: 'Impact figures (optional)', type: 'lines', placeholder: 'e.g. 120 students reached — press Enter' },
      ]}
      columns={[{ label: 'Date', render: (x) => <span class="num">{fmtDate(x.date)}</span> }, { label: 'Title', render: (x) => <b>{x.title}</b> }, { label: 'Type', render: (x) => <span class="chip">{UPDATE_TYPES.find((t) => t.value === x.type)?.label}</span> }]} />;
  }
}

const MEMBER_STATUS = [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }];
const PARTNER_STATUS = [{ value: 'prospect', label: 'Prospect' }, { value: 'pending', label: 'In discussion' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Paused' }, { value: 'closed', label: 'Ended' }];
const OUTREACH_STATUS = [{ value: 'contacted', label: 'Contacted' }, { value: 'pending', label: 'Awaiting reply' }, { value: 'confirmed', label: 'Positive' }, { value: 'declined', label: 'Declined' }, { value: 'closed', label: 'Closed' }];
const UPDATE_TYPES = [{ value: 'announcement', label: 'Announcement' }, { value: 'collaboration', label: 'Collaboration announcement' }, { value: 'project', label: 'Project update' }, { value: 'impact', label: 'Impact report' }];

function Overview({ org, onEdit }: { org: Row; onEdit: () => void }) {
  const data = useLive(async () => {
    const f = (x: Row) => x.orgId === org.id;
    const [members, partners, outreach, meetings, updates, projects] = await Promise.all(['members', 'partners', 'outreach', 'meetings', 'orgUpdates', 'projects'].map((t) => table(t as any).filter(f).toArray()));
    const today = todayKey();
    const activity = [
      ...members.map((x) => ({ at: x.updatedAt, text: `Team: ${x.name}`, route: `org/team?open=${x.id}` })),
      ...partners.map((x) => ({ at: x.updatedAt, text: `Partner: ${x.name}`, route: `org/partners?open=${x.id}` })),
      ...outreach.map((x) => ({ at: x.updatedAt, text: `Outreach: ${x.organization}`, route: `org/outreach?open=${x.id}` })),
      ...meetings.map((x) => ({ at: x.updatedAt, text: `${x.kind === 'event' ? 'Event' : 'Meeting'}: ${x.title}`, route: `org/meetings?open=${x.id}` })),
      ...updates.map((x) => ({ at: x.updatedAt, text: `Update: ${x.title}`, route: `org/updates?open=${x.id}` })),
      ...projects.map((x) => ({ at: x.updatedAt, text: `Project: ${x.title}`, route: `org/projects?open=${x.id}` })),
    ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);
    return {
      members: members.filter((m) => m.status === 'active').length, partners: partners.filter((p) => p.status === 'active').length,
      projects: projects.filter((p) => p.status !== 'done').length,
      nextMeetings: meetings.filter((m) => m.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4),
      followUps: ([...partners.map((p) => ({ ...p, label: p.name, r: 'partners' })), ...outreach.filter((o) => o.status !== 'closed' && o.status !== 'declined').map((o) => ({ ...o, label: o.organization, r: 'outreach' }))] as any[]).filter((x) => x.followUp).sort((a, b) => a.followUp.localeCompare(b.followUp)).slice(0, 5),
      latest: updates.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3), activity,
    };
  }, [org.id]);
  if (!data) return null;
  return (
    <div class="stack">
      <Card>
        <div class="org-hero">
          <div class="org-hero__logo" style={{ borderColor: org.color }}>{org.logoId ? <FileImage id={org.logoId} alt={`${org.name} logo`} /> : <span class="serif" style={{ fontSize: 28, color: org.color || 'var(--accent-strong)' }}>{org.name[0]}</span>}</div>
          <div class="grow">
            <h2 style={{ fontSize: 'var(--fs-2xl)' }}>{org.name}</h2>
            {org.description ? <p class="muted" style={{ marginTop: 6 }}>{org.description}</p> : <p class="muted small" style={{ marginTop: 6 }}>Add a description, logo and details in the profile.</p>}
            <div class="row__meta">{org.website && <a href={/^https?:/.test(org.website) ? org.website : 'https://' + org.website} target="_blank" rel="noopener">{org.website}</a>}{org.email && <span>{org.email}</span>}{org.location && <span>{org.location}</span>}{org.founded && <span>Founded {fmtDate(org.founded)}</span>}</div>
          </div>
          <Button size="sm" icon="edit" onClick={onEdit}>Edit profile</Button>
        </div>
      </Card>
      <div class="grid-3">
        <Card><div class="stat"><span class="stat__value">{data.members}</span><span class="stat__label">active members</span></div></Card>
        <Card><div class="stat"><span class="stat__value">{data.projects}</span><span class="stat__label">open projects</span></div></Card>
        <Card><div class="stat"><span class="stat__value">{data.partners}</span><span class="stat__label">active partners</span></div></Card>
      </div>
      <div class="grid-2">
        <Card title="Upcoming meetings & events">{!data.nextMeetings.length ? <p class="small muted">None scheduled.</p> : <div class="list">{data.nextMeetings.map((m) => <div class="row row--click" onClick={() => navigate('org/meetings', { open: m.id })}><span class="time-col">{fmtShort(m.date)}</span><div class="row__main"><div class="row__title">{m.title}</div><div class="row__meta">{m.time && fmtTime(m.time)}{m.location && ' · ' + m.location}</div></div></div>)}</div>}</Card>
        <Card title="Follow-ups">{!data.followUps.length ? <p class="small muted">No follow-ups scheduled.</p> : <div class="list">{data.followUps.map((f: any) => <div class="row row--click" onClick={() => navigate(`org/${f.r}`, { open: f.id })}><span class={'time-col ' + (f.followUp < todayKey() ? 'badge-high' : '')}>{fmtShort(f.followUp)}</span><div class="row__main"><div class="row__title">{f.label}</div><div class="row__meta">{relDay(f.followUp)}</div></div></div>)}</div>}</Card>
        <Card title="Latest announcements">{!data.latest.length ? <p class="small muted">Nothing posted yet.</p> : <div class="list">{data.latest.map((u) => <div class="row row--click" onClick={() => navigate('org/updates', { open: u.id })}><span class="time-col">{fmtShort(u.date)}</span><div class="row__main"><div class="row__title">{u.title}</div></div></div>)}</div>}</Card>
        <Card title="Activity history">{!data.activity.length ? <p class="small muted">Activity appears here as you add and edit records.</p> : <div class="list">{data.activity.map((a) => <div class="row row--click" onClick={() => { const [p, q] = a.route.split('?'); navigate(p, Object.fromEntries(new URLSearchParams(q))); }}><span class="time-col">{fmtShort(a.at.slice(0, 10))}</span><div class="row__main"><div class="row__title">{a.text}</div></div></div>)}</div>}</Card>
      </div>
    </div>
  );
}
