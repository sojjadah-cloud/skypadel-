import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { api } from '@/services/api';
import { useLang } from '@/hooks/ui';
import { useMe } from '@/hooks/data';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Form';
import { Badge, EmptyState, ErrorState, Loader } from '@/components/ui/Feedback';
import { Drawer } from '@/components/ui/Overlay';
import { PageHeader, Pagination, Table, useAdminMutation } from './shared';
import { formatDateTime } from '@/utils/format';
import type { Role } from '@/types/api';

type View = 'customers' | 'users' | 'audit';
interface CustomerRow { id: string; name: string; phone: string; email: string | null; createdAt: string; _count: { bookings: number; orders: number }; user: { id: string; email: string } | null }
interface UserRow { id: string; email: string; name: string; phone: string | null; role: Role; isActive: boolean; createdAt: string }
interface LogRow { id: string; action: string; entity: string; entityId: string | null; createdAt: string; ip: string | null; actor: { name: string; email: string } | null; meta: unknown }

function NewUser({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'STAFF' as 'STAFF' | 'ADMIN' });
  const save = useAdminMutation(() => api.post('/api/admin/users', f), [['admin', 'users']], onClose);
  return (
    <Drawer padded open onClose={onClose} title={t('admin.users.add')}>
      <div className="flex flex-col gap-4">
        <Input label={t('auth.name')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Input label={t('auth.email')} type="email" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <Input label={t('admin.users.password')} type="text" dir="ltr" autoComplete="new-password" hint={t('auth.passwordHint')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <Select label={t('admin.table.role')} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as 'STAFF' })}>
          <option value="STAFF">{t('admin.users.roles.STAFF')}</option>
          <option value="ADMIN">{t('admin.users.roles.ADMIN')}</option>
        </Select>
        <Button loading={save.isPending} disabled={f.name.length < 2 || !f.email.includes('@') || f.password.length < 10} onClick={() => save.mutate(undefined)}>{t('common.add')}</Button>
      </div>
    </Drawer>
  );
}

export default function PeopleAdmin({ view }: { view: View }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { data: me } = useMe();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const path = view === 'audit' ? '/api/admin/audit-logs' : `/api/admin/${view}`;
  const list = useQuery({
    queryKey: ['admin', view, { q, page }],
    placeholderData: keepPreviousData,
    queryFn: () => api.get<{ customers?: CustomerRow[]; users?: UserRow[]; logs?: LogRow[]; total: number; pageSize: number }>(path, { q: view === 'audit' ? undefined : q || undefined, page, pageSize: 25 }),
  });
  const patchUser = useAdminMutation(({ id, ...body }: { id: string; role?: Role; isActive?: boolean }) => api.patch(`/api/admin/users/${id}`, body), [['admin', 'users']]);
  const rows = list.data?.customers ?? list.data?.users ?? list.data?.logs ?? [];

  return (
    <div>
      <PageHeader title={t(`admin.nav.${view}`)} actions={view === 'users' && <Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>{t('admin.users.add')}</Button>} />
      {view !== 'audit' && (
        <div className="relative mb-4 max-w-md">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input className="input-base h-10 ps-10 text-sm" placeholder={t('admin.table.name')} aria-label={t('admin.table.name')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
      )}
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <>
          <Table
            head={
              view === 'customers'
                ? [t('admin.table.name'), t('admin.table.phone'), t('admin.table.email'), t('admin.table.bookings'), t('admin.table.orders'), t('admin.table.created')]
                : view === 'users'
                  ? [t('admin.table.name'), t('admin.table.email'), t('admin.table.role'), t('admin.table.active'), t('admin.table.created')]
                  : [t('admin.table.created'), t('admin.table.actor'), t('admin.table.action'), t('admin.table.entity')]
            }
            empty={list.isLoading ? <Loader /> : !rows.length ? <EmptyState title={t('admin.dash.none')} /> : null}
          >
            {view === 'customers' &&
              list.data?.customers?.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-semibold">{c.name} {c.user && <Badge className="ms-1">✓</Badge>}</td>
                  <td className="ltr-nums px-4 py-3"><a href={`tel:${c.phone}`}>{c.phone}</a></td>
                  <td className="px-4 py-3">{c.email ?? '—'}</td>
                  <td className="px-4 py-3 tabular-nums">{c._count.bookings}</td>
                  <td className="px-4 py-3 tabular-nums">{c._count.orders}</td>
                  <td className="px-4 py-3 text-muted">{formatDateTime(c.createdAt, lang)}</td>
                </tr>
              ))}
            {view === 'users' &&
              list.data?.users?.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-semibold">{u.name}</td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">
                    <select className="input-base h-9 w-auto text-sm" value={u.role} disabled={u.id === me?.id} onChange={(e) => patchUser.mutate({ id: u.id, role: e.target.value as Role })} aria-label={t('admin.table.role')}>
                      {(['ADMIN', 'STAFF', 'CUSTOMER'] as Role[]).map((r) => <option key={r} value={r}>{t(`admin.users.roles.${r}`)}</option>)}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <Button size="sm" variant={u.isActive ? 'outline' : 'primary'} disabled={u.id === me?.id} onClick={() => patchUser.mutate({ id: u.id, isActive: !u.isActive })}>
                      {u.isActive ? t('admin.users.deactivate') : t('admin.users.activate')}
                    </Button>
                  </td>
                  <td className="px-4 py-3 text-muted">{formatDateTime(u.createdAt, lang)}</td>
                </tr>
              ))}
            {view === 'audit' &&
              list.data?.logs?.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(l.createdAt, lang)}</td>
                  <td className="px-4 py-3">{l.actor?.name ?? '—'}</td>
                  <td className="ltr-nums px-4 py-3 font-mono text-[12px]">{l.action}</td>
                  <td className="px-4 py-3 text-[12px]">
                    {l.entity} <span className="ltr-nums text-muted">{l.entityId?.slice(0, 10)}</span>
                  </td>
                </tr>
              ))}
          </Table>
          {list.data && <Pagination page={page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
        </>
      )}
      {adding && <NewUser onClose={() => setAdding(false)} />}
    </div>
  );
}
