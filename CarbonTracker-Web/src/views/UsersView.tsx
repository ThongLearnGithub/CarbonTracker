import { useState } from 'react'
import { Coins, Edit3, KeyRound, Plus, Search, Trash2 } from 'lucide-react'
import type { AdminUser, Role } from '../api'
import { downloadCsv, formatDate, formatNumber, roleLabels, sortRows } from '../format'
import { usePaged, useSort } from '../hooks'
import type { Filter, Loaded, Nav } from '../types'
import {
  Button,
  EmptyState,
  ErrorState,
  ExportButton,
  LoadingRows,
  PanelHeading,
  Pagination,
  SearchField,
  Segmented,
  SelectField,
  SortHeader,
  type Source,
  UserLink,
} from '../ui'

type Column = 'name' | 'role' | 'credits' | 'trips' | 'co2' | 'status' | 'joined'

const value = (user: AdminUser, column: Column): string | number => {
  switch (column) {
    case 'name':
      return user.full_name
    case 'role':
      return user.role
    case 'credits':
      return user.credits_balance
    case 'trips':
      return user.trip_count
    case 'co2':
      return user.co2_saved_kg
    case 'status':
      return user.is_active ? 1 : 0
    case 'joined':
      return user.created_at ?? ''
  }
}

export default function UsersView({
  data,
  source,
  nav,
  filter,
  reload,
}: {
  data: Loaded<AdminUser[]>
  source: Source
  nav: Nav
  filter: Filter
  reload: () => void
}) {
  const [search, setSearch] = useState(filter.query ?? '')
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>((filter.status as 'active' | 'inactive') ?? 'all')
  const [role, setRole] = useState<'all' | Role>('all')
  const { sort, toggle } = useSort<Column>('name')
  const users = data.status === 'loading' ? [] : (data.value ?? [])

  const query = search.trim().toLowerCase()
  const matching = users.filter(
    (user) =>
      `${user.full_name} ${user.email}`.toLowerCase().includes(query) && (role === 'all' || user.role === role),
  )
  const filtered = sortRows(
    matching.filter((user) => status === 'all' || (status === 'active') === user.is_active),
    sort,
    value,
  )
  const { rows, pager, reset } = usePaged(filtered)
  const change = <T,>(setter: (value: T) => void) => (next: T) => {
    setter(next)
    reset()
  }

  return (
    <section className="content-card">
      <PanelHeading
        eyebrow="People"
        title="User Management"
        description="Accounts of the mobile app and this console. Click a row for the credit history, trips and redemptions."
        source={source}
        actions={
          <>
            <SearchField value={search} placeholder="Search name or email…" onChange={change(setSearch)} />
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'users.csv',
                  ['ID', 'Name', 'Email', 'Role', 'Active', 'Credits', 'Trips', 'CO2 saved (kg)', 'Joined'],
                  filtered.map((u) => [u.id, u.full_name, u.email, u.role, u.is_active ? 'yes' : 'no', u.credits_balance, u.trip_count, u.co2_saved_kg, u.created_at]),
                )
              }
            />
            <Button onClick={() => nav.dialog({ type: 'user' })}>
              <Plus size={17} /> Add user
            </Button>
          </>
        }
      />
      <div className="toolbar">
        <Segmented
          value={status}
          onChange={change(setStatus)}
          options={[
            { value: 'all', label: 'All', count: matching.length },
            { value: 'active', label: 'Active', count: matching.filter((u) => u.is_active).length },
            { value: 'inactive', label: 'Disabled', count: matching.filter((u) => !u.is_active).length },
          ]}
        />
        <SelectField label="Filter by role" value={role} onChange={(next) => change(setRole)(next as 'all' | Role)}>
          <option value="all">All roles</option>
          <option value="user">Users</option>
          <option value="admin">Administrators</option>
          <option value="merchant">Merchants</option>
        </SelectField>
      </div>
      {data.status === 'loading' ? (
        <LoadingRows />
      ) : data.status === 'error' && !data.value ? (
        <ErrorState message={data.error} onRetry={reload} />
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <SortHeader label="Name" column="name" sort={sort} onSort={toggle} />
                  <SortHeader label="Role" column="role" sort={sort} onSort={toggle} />
                  <SortHeader label="Credits" column="credits" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="Trips" column="trips" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="CO₂ saved (kg)" column="co2" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="Status" column="status" sort={sort} onSort={toggle} />
                  <SortHeader label="Joined" column="joined" sort={sort} onSort={toggle} />
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((user) => (
                  <tr key={user.id} className="clickable-row" onClick={() => nav.openUser(user.id)}>
                    <td>
                      <UserLink id={user.id} name={user.full_name} email={user.email} onOpen={nav.openUser} />
                    </td>
                    <td>
                      <span className={`role-tag ${user.role}`}>{roleLabels[user.role]}</span>
                      {user.id === nav.selfId && <span className="role-tag you">You</span>}
                    </td>
                    <td className="align-right">
                      <span className="credit-balance">
                        <span className="credit-dot" />
                        {formatNumber(user.credits_balance)}
                      </span>
                    </td>
                    <td className="align-right">{formatNumber(user.trip_count)}</td>
                    <td className="align-right">{formatNumber(user.co2_saved_kg, 1)}</td>
                    <td>
                      <button
                        type="button"
                        className={`status ${user.is_active ? 'active' : 'inactive'} status-button`}
                        title={user.is_active ? 'Click to disable this account' : 'Click to enable this account'}
                        disabled={user.id === nav.selfId}
                        onClick={(event) => {
                          event.stopPropagation()
                          nav.dialog({ type: 'toggle-user', user })
                        }}
                      >
                        <i />
                        {user.is_active ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                    <td className="muted-cell">{formatDate(user.created_at)}</td>
                    <td>
                      <div className="row-actions" onClick={(event) => event.stopPropagation()}>
                        <button type="button" title="Adjust credits" aria-label={`Adjust credits of ${user.full_name}`} onClick={() => nav.dialog({ type: 'credits', user })}>
                          <Coins size={16} />
                        </button>
                        <button type="button" title="Set password" aria-label={`Set password of ${user.full_name}`} onClick={() => nav.dialog({ type: 'password', user })}>
                          <KeyRound size={16} />
                        </button>
                        <button type="button" title="Edit" aria-label={`Edit ${user.full_name}`} onClick={() => nav.dialog({ type: 'user', user })}>
                          <Edit3 size={16} />
                        </button>
                        <button
                          type="button"
                          className="delete"
                          title={user.id === nav.selfId ? 'You cannot delete your own account' : 'Delete'}
                          aria-label={`Delete ${user.full_name}`}
                          disabled={user.id === nav.selfId}
                          onClick={() => nav.dialog({ type: 'delete-user', user })}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && (
            <EmptyState
              icon={<Search size={27} />}
              title={users.length === 0 ? 'No accounts yet' : 'No users found'}
              text={users.length === 0 ? 'Accounts appear when people sign in to the mobile app.' : 'Try another name, email or filter.'}
              action={
                users.length === 0 ? (
                  <Button onClick={() => nav.dialog({ type: 'user' })}>
                    <Plus size={16} /> Add user
                  </Button>
                ) : (
                  <Button
                    variant="quiet"
                    onClick={() => {
                      setSearch('')
                      setStatus('all')
                      setRole('all')
                    }}
                  >
                    Clear filters
                  </Button>
                )
              }
            />
          )}
          <Pagination {...pager} />
        </>
      )}
    </section>
  )
}
