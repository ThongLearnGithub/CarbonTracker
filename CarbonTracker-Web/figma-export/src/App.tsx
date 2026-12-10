import { useMemo, useState, type ReactNode } from "react"
import {
  Activity,
  Bell,
  Bike,
  Bus,
  CalendarDays,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleDollarSign,
  Download,
  FileChartColumn,
  Filter,
  Gauge,
  Gift,
  LayoutDashboard,
  Leaf,
  Menu,
  MoreHorizontal,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  TrainFront,
  TrendingDown,
  TrendingUp,
  UsersRound,
  X,
  Zap,
} from "lucide-react"
import "./index.css"

type Page = "Dashboard" | "Trip Records" | "User Management" | "Emission Factors" | "Environmental Analytics" | "Voucher & Credits" | "Settings"

const nav: { label: Page icon: typeof Activity }[] = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Trip Records", icon: Activity },
  { label: "User Management", icon: UsersRound },
  { label: "Emission Factors", icon: SlidersHorizontal },
  { label: "Environmental Analytics", icon: FileChartColumn },
  { label: "Voucher & Credits", icon: Gift },
  { label: "Settings", icon: Settings },
]

const trips = [
  {
    id: "TRP-83921",
    user: "USR-1048",
    mode: "Metro",
    distance: 12.4,
    duration: "32 min",
    emitted: 0.51,
    saved: 1.94,
    credits: 19,
    date: "24 Jun 2025, 09:42",
  },
  {
    id: "TRP-83920",
    user: "USR-2871",
    mode: "Bicycle",
    distance: 6.8,
    duration: "24 min",
    emitted: 0,
    saved: 1.16,
    credits: 12,
    date: "24 Jun 2025, 09:28",
  },
  {
    id: "TRP-83919",
    user: "USR-0927",
    mode: "Electric bus",
    distance: 18.2,
    duration: "48 min",
    emitted: 0.73,
    saved: 2.64,
    credits: 26,
    date: "24 Jun 2025, 09:14",
  },
  {
    id: "TRP-83918",
    user: "USR-4012",
    mode: "Walking",
    distance: 2.3,
    duration: "29 min",
    emitted: 0,
    saved: 0.39,
    credits: 4,
    date: "24 Jun 2025, 08:57",
  },
  {
    id: "TRP-83917",
    user: "USR-1843",
    mode: "Carpool",
    distance: 22.7,
    duration: "41 min",
    emitted: 2.31,
    saved: 1.55,
    credits: 16,
    date: "24 Jun 2025, 08:41",
  },
  {
    id: "TRP-83916",
    user: "USR-3310",
    mode: "Train",
    distance: 31.6,
    duration: "52 min",
    emitted: 1.08,
    saved: 4.29,
    credits: 43,
    date: "24 Jun 2025, 08:20",
  },
]

const users = [
  {
    id: "USR-1048",
    name: "Aisha Rahman",
    email: "a.rahman@example.org",
    joined: "12 Feb 2025",
    trips: 142,
    saved: "128.4 kg",
    credits: "1,284",
    status: "Active",
  },
  {
    id: "USR-2871",
    name: "Daniel Wong",
    email: "d.wong@example.org",
    joined: "03 Mar 2025",
    trips: 98,
    saved: "76.2 kg",
    credits: "762",
    status: "Active",
  },
  {
    id: "USR-0927",
    name: "Mei Lin Tan",
    email: "m.tan@example.org",
    joined: "28 Jan 2025",
    trips: 201,
    saved: "189.7 kg",
    credits: "1,897",
    status: "Active",
  },
  {
    id: "USR-4012",
    name: "Ravi Prakash",
    email: "r.prakash@example.org",
    joined: "21 Apr 2025",
    trips: 43,
    saved: "31.8 kg",
    credits: "318",
    status: "Pending",
  },
  {
    id: "USR-1843",
    name: "Nur Izzati",
    email: "n.izzati@example.org",
    joined: "17 Feb 2025",
    trips: 116,
    saved: "94.1 kg",
    credits: "941",
    status: "Active",
  },
]

function Button({
  children,
  variant = "primary",
  icon,
  onClick,
  disabled,
}: {
  children: ReactNode
  variant?: "primary" | "secondary" | "ghost"
  icon?: ReactNode
  onClick?: () => void
  disabled?: boolean
}) {
  return (
    <button className={`btn ${variant}`} onClick={onClick} disabled={disabled}>
      {icon}
      {children}
    </button>
  )
}

function Select({
  value,
  onChange,
  children,
  ariaLabel,
}: {
  value: string
  onChange?: (v: string) => void
  children: ReactNode
  ariaLabel: string
}) {
  return (
    <div className="select-wrap">
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
      >
        {children}
      </select>
      <ChevronDown size={15} />
    </div>
  )
}

function Badge({
  children,
  tone = "green",
}: {
  children: ReactNode
  tone?: "green" | "blue" | "amber" | "gray" | "red"
}) {
  return <span className={`badge ${tone}`}>{children}</span>
}

function Card({
  children,
  className = "",
}: {
  children: ReactNode
  className?: string
}) {
  return <section className={`card ${className}`}>{children}</section>
}

function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <div className="page-header">
      <div>
        <div className="breadcrumb">
          Government portal <ChevronRight size={13} /> <span>{title}</span>
        </div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="page-actions">{children}</div>
    </div>
  )
}

function Metric({
  label,
  value,
  change,
  icon: Icon,
  tone = "green",
}: {
  label: string
  value: string
  change: string
  icon: typeof Activity
  tone?: string
}) {
  return (
    <Card className="metric-card">
      <div className={`metric-icon ${tone}`}>
        <Icon size={19} />
      </div>
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      <div className="metric-change">
        <TrendingUp size={13} /> {change} <span>vs prior period</span>
      </div>
    </Card>
  )
}

function AreaChart({ dual = false }: { dual?: boolean }) {
  return (
    <div className="chart-wrap">
      <div className="y-labels">
        <span>32t</span>
        <span>24t</span>
        <span>16t</span>
        <span>8t</span>
        <span>0</span>
      </div>
      <svg
        className="area-chart"
        viewBox="0 0 700 230"
        preserveAspectRatio="none"
        role="img"
        aria-label="CO2 savings trend chart"
      >
        <defs>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1b7f55" stopOpacity=".22" />
            <stop offset="100%" stopColor="#1b7f55" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[20, 65, 110, 155, 200].map((y) => (
          <line key={y} x1="0" y1={y} x2="700" y2={y} className="gridline" />
        ))}
        <path
          d="M0 187 C45 171 73 179 112 151 S181 164 226 130 S298 146 347 108 S425 122 470 82 S550 96 586 61 S657 72 700 32 L700 230 L0 230Z"
          fill="url(#area)"
        />
        <path
          d="M0 187 C45 171 73 179 112 151 S181 164 226 130 S298 146 347 108 S425 122 470 82 S550 96 586 61 S657 72 700 32"
          className="line green-line"
        />
        {dual && (
          <path
            d="M0 118 C55 112 78 135 125 120 S203 108 245 113 S310 89 360 98 S438 80 485 91 S553 66 600 75 S657 53 700 65"
            className="line gray-line"
          />
        )}
        <circle cx="586" cy="61" r="5" className="point" />
      </svg>
      <div className="x-labels">
        <span>Jan</span>
        <span>Feb</span>
        <span>Mar</span>
        <span>Apr</span>
        <span>May</span>
        <span>Jun</span>
      </div>
    </div>
  )
}

function DonutChart() {
  const items = [
    ["Metro", 32, "#176b49"],
    ["Bus", 26, "#54a578"],
    ["Walking", 18, "#99c7a8"],
    ["Bicycle", 14, "#d8aa3d"],
    ["Other", 10, "#dfe5e1"],
  ]
  return (
    <div className="donut-layout">
      <div className="donut">
        <div>
          <strong>83.4k</strong>
          <span>trips</span>
        </div>
      </div>
      <div className="legend">
        {items.map(([name, val, color]) => (
          <div key={name}>
            <span className="legend-dot" style={{ background: color }} />
            <span>{name}</span>
            <b>{val}%</b>
          </div>
        ))}
      </div>
    </div>
  )
}

function Toolbar({
  search,
  setSearch,
  mode,
  setMode,
}: {
  search: string
  setSearch: (s: string) => void
  mode?: string
  setMode?: (s: string) => void
}) {
  return (
    <div className="toolbar">
      <label className="search field-search">
        <Search size={17} />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search records…"
        />
      </label>
      {setMode && (
        <Select
          value={mode || "All modes"}
          onChange={setMode}
          ariaLabel="Transportation mode"
        >
          <option>All modes</option>
          <option>Metro</option>
          <option>Bicycle</option>
          <option>Electric bus</option>
          <option>Walking</option>
          <option>Carpool</option>
          <option>Train</option>
        </Select>
      )}
      <Button variant="secondary" icon={<CalendarDays size={16} />}>
        01–24 Jun 2025
      </Button>
      <Button variant="secondary" icon={<Filter size={16} />}>
        More filters
      </Button>
    </div>
  )
}

function Dashboard({ goToTrips }: { goToTrips: () => void }) {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="A national overview of sustainable mobility activity and environmental impact."
      >
        <Button variant="secondary" icon={<Download size={16} />}>
          Export summary
        </Button>
        <Button icon={<CalendarDays size={16} />}>
          Last 30 days <ChevronDown size={14} />
        </Button>
      </PageHeader>
      <div className="sample-note">
        <CircleCheck size={16} />
        <span>
          <strong>Prototype data:</strong> All figures shown are illustrative
          and not connected to the production Carbon Tracker backend.
        </span>
      </div>
      <div className="metrics-grid">
        <Metric
          label="Registered users"
          value="48,291"
          change="8.4%"
          icon={UsersRound}
        />
        <Metric
          label="Recorded trips"
          value="1,284,630"
          change="12.1%"
          icon={Activity}
          tone="blue"
        />
        <Metric
          label="CO₂ emitted"
          value="186.2 t"
          change="3.2%"
          icon={Gauge}
          tone="amber"
        />
        <Metric label="CO₂ saved" value="428.7 t" change="14.7%" icon={Leaf} />
        <Metric
          label="Credits issued"
          value="4.29M"
          change="11.9%"
          icon={Zap}
          tone="purple"
        />
        <Metric
          label="Vouchers redeemed"
          value="16,842"
          change="6.5%"
          icon={Gift}
          tone="rose"
        />
      </div>
      <div className="two-col charts">
        <Card>
          <div className="card-head">
            <div>
              <h2>CO₂ savings trend</h2>
              <p>Tonnes of avoided emissions per month</p>
            </div>
            <Badge>+14.7%</Badge>
          </div>
          <AreaChart />
        </Card>
        <Card>
          <div className="card-head">
            <div>
              <h2>Transport mode distribution</h2>
              <p>Share of recorded trips this period</p>
            </div>
            <button className="icon-btn">
              <MoreHorizontal size={19} />
            </button>
          </div>
          <DonutChart />
        </Card>
      </div>
      <div className="content-grid">
        <Card className="table-card">
          <div className="card-head table-title">
            <div>
              <h2>Recent trip records</h2>
              <p>Latest trips recorded across the platform</p>
            </div>
            <Button variant="ghost" onClick={goToTrips}>
              View all <ChevronRight size={15} />
            </Button>
          </div>
          <TripTable compact onRow={() => goToTrips()} />
        </Card>
        <Card>
          <div className="card-head">
            <div>
              <h2>Platform activity</h2>
              <p>Operational updates</p>
            </div>
          </div>
          <div className="activity-list">
            <div>
              <span className="activity-icon">
                <Zap size={16} />
              </span>
              <p>
                <b>12,480 credits issued</b>
                <small>Daily issuance batch completed</small>
              </p>
              <time>10 min</time>
            </div>
            <div>
              <span className="activity-icon blue">
                <UsersRound size={16} />
              </span>
              <p>
                <b>326 new registrations</b>
                <small>In the past 24 hours</small>
              </p>
              <time>1 hr</time>
            </div>
            <div>
              <span className="activity-icon amber">
                <Gift size={16} />
              </span>
              <p>
                <b>418 voucher redemptions</b>
                <small>Successfully processed</small>
              </p>
              <time>3 hrs</time>
            </div>
            <div>
              <span className="activity-icon gray">
                <ShieldCheck size={16} />
              </span>
              <p>
                <b>Reference data reviewed</b>
                <small>No changes were published</small>
              </p>
              <time>1 day</time>
            </div>
          </div>
        </Card>
      </div>
    </>
  )
}

function TripTable({
  compact = false,
  rows = trips,
  onRow,
}: {
  compact?: boolean
  rows?: typeof trips
  onRow: (t: typeof trips[number]) => void
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Trip ID</th>
            <th>User ref.</th>
            <th>Mode</th>
            <th>Distance</th>
            {!compact && <th>Duration</th>}
            <th>CO₂ emitted</th>
            <th>CO₂ saved</th>
            <th>Credits</th>
            {!compact && <th>Trip date</th>}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, compact ? 5 : undefined).map((t) => (
            <tr key={t.id} onClick={() => onRow(t)}>
              <td>
                <strong className="link">{t.id}</strong>
              </td>
              <td>{t.user}</td>
              <td>
                <span className="mode-icon">
                  {t.mode === "Bicycle" ? (
                    <Bike />
                  ) : t.mode === "Metro" || t.mode === "Train" ? (
                    <TrainFront />
                  ) : t.mode.includes("bus") ? (
                    <Bus />
                  ) : (
                    <Car />
                  )}
                  {t.mode}
                </span>
              </td>
              <td>{t.distance} km</td>
              {!compact && <td>{t.duration}</td>}
              <td>{t.emitted.toFixed(2)} kg</td>
              <td className="positive">+{t.saved.toFixed(2)} kg</td>
              <td>{t.credits}</td>
              {!compact && <td>{t.date}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TripRecords() {
  const [search, setSearch] = useState("")
  const [mode, setMode] = useState("All modes")
  const [selected, setSelected] = useState<typeof trips[number] | null>(null)
  const [page, setPage] = useState(1)
  const filtered = trips.filter(
    (t) =>
      (mode === "All modes" || t.mode === mode) &&
      `${t.id} ${t.user} ${t.mode}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  )
  return (
    <>
      <PageHeader
        title="Trip Records"
        description="Inspect recorded mobility activity and environmental calculations."
      >
        <Button variant="secondary" icon={<Download size={16} />}>
          Export records
        </Button>
      </PageHeader>
      <div className="sample-note">
        <CircleCheck size={16} />
        <span>
          Illustrative records for interface demonstration only. Values do not
          represent actual users or trips.
        </span>
      </div>
      <Card className="table-card">
        <Toolbar
          search={search}
          setSearch={setSearch}
          mode={mode}
          setMode={setMode}
        />
        <div className="result-meta">
          <span>
            <b>{filtered.length}</b> illustrative records shown
          </span>
          <span>Updated moments ago</span>
        </div>
        {filtered.length ? (
          <TripTable rows={filtered} onRow={setSelected} />
        ) : (
          <EmptyState
            title="No matching trips"
            text="Try changing your search or transportation mode filter."
          />
        )}
        <Pagination page={page} setPage={setPage} />
      </Card>
      {selected && (
        <SidePanel
          title="Trip details"
          subtitle={selected.id}
          onClose={() => setSelected(null)}
        >
          <div className="detail-status">
            <Badge>Verified record</Badge>
            <span>{selected.date}</span>
          </div>
          <DetailGrid
            items={[
              ["User reference", selected.user],
              ["Transportation mode", selected.mode],
              ["Distance", `${selected.distance} km`],
              ["Trip duration", selected.duration],
              ["CO₂ emitted", `${selected.emitted.toFixed(2)} kg CO₂e`],
              ["CO₂ saved", `${selected.saved.toFixed(2)} kg CO₂e`],
              ["Credits earned", `${selected.credits} credits`],
              ["Data source", "Illustrative prototype"],
            ]}
          />
          <div className="calculation-note">
            <ShieldCheck size={18} />
            <div>
              <b>Calculation transparency</b>
              <p>
                Environmental values shown here are sample data. Future
                integration should display the applicable factor and calculation
                provenance from the existing backend.
              </p>
            </div>
          </div>
          <Button variant="secondary" icon={<Download size={16} />}>
            Download record
          </Button>
        </SidePanel>
      )}
    </>
  )
}

function UserManagement() {
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<typeof users[number] | null>(null)
  const filtered = users.filter((u) =>
    `${u.name} ${u.id} ${u.email}`.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <>
      <PageHeader
        title="User Management"
        description="Browse registered accounts and review mobility participation."
      >
        <Badge tone="gray">Read-only access</Badge>
      </PageHeader>
      <Card className="table-card">
        <Toolbar search={search} setSearch={setSearch} />
        <div className="result-meta">
          <span>
            <b>48,291</b> total illustrative users
          </span>
          <span>Account changes require elevated authorization</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>User reference</th>
                <th>Joined</th>
                <th>Recorded trips</th>
                <th>CO₂ saved</th>
                <th>Credit balance</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.id} onClick={() => setSelected(u)}>
                  <td>
                    <div className="user-cell">
                      <Avatar name={u.name} />
                      <span>
                        <b>{u.name}</b>
                        <small>{u.email}</small>
                      </span>
                    </div>
                  </td>
                  <td>{u.id}</td>
                  <td>{u.joined}</td>
                  <td>{u.trips}</td>
                  <td className="positive">{u.saved}</td>
                  <td>{u.credits}</td>
                  <td>
                    <Badge tone={u.status === "Active" ? "green" : "amber"}>
                      {u.status}
                    </Badge>
                  </td>
                  <td>
                    <ChevronRight size={16} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={1} setPage={() => {}} />
      </Card>
      {selected && (
        <SidePanel
          title="User profile"
          subtitle="Read-only account overview"
          onClose={() => setSelected(null)}
        >
          <div className="profile-block">
            <Avatar name={selected.name} />
            <div>
              <h2>{selected.name}</h2>
              <p>{selected.email}</p>
              <Badge>{selected.status}</Badge>
            </div>
          </div>
          <DetailGrid
            items={[
              ["User reference", selected.id],
              ["Member since", selected.joined],
              ["Recorded trips", String(selected.trips)],
              ["Estimated CO₂ saved", selected.saved],
              ["Available credits", selected.credits],
              ["Account access", "End-user mobile app"],
            ]}
          />
          <h3>Participation summary</h3>
          <div className="mini-stats">
            <div>
              <b>Metro</b>
              <span>Most used mode</span>
            </div>
            <div>
              <b>19 trips</b>
              <span>This month</span>
            </div>
          </div>
          <div className="calculation-note">
            <ShieldCheck size={18} />
            <div>
              <b>Protected account data</b>
              <p>
                This government view is read-only by default. Editing controls
                should only be enabled where supported and explicitly
                authorized.
              </p>
            </div>
          </div>
        </SidePanel>
      )}
    </>
  )
}

const factors = [
  {
    mode: "Passenger car",
    category: "Road · Private vehicle",
    unit: "kg CO₂e / passenger-km",
    value: "Configured value",
    updated: "14 May 2025",
    status: "Active",
  },
  {
    mode: "Public bus",
    category: "Road · Public transit",
    unit: "kg CO₂e / passenger-km",
    value: "Configured value",
    updated: "14 May 2025",
    status: "Active",
  },
  {
    mode: "Metro / urban rail",
    category: "Rail · Electric transit",
    unit: "kg CO₂e / passenger-km",
    value: "Configured value",
    updated: "02 Apr 2025",
    status: "Active",
  },
  {
    mode: "Bicycle",
    category: "Active mobility",
    unit: "kg CO₂e / passenger-km",
    value: "Configured value",
    updated: "02 Apr 2025",
    status: "Active",
  },
]

function EmissionFactors() {
  const [editing, setEditing] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  return (
    <>
      <PageHeader
        title="Emission Factors"
        description="Review transportation reference data used by environmental calculations."
      >
        <Button variant="secondary" icon={<Download size={16} />}>
          Export reference data
        </Button>
      </PageHeader>
      <div className="warning-note">
        <ShieldCheck size={17} />
        <span>
          <strong>Controlled reference data.</strong> Official values are
          intentionally not included in this prototype. Publishing changes
          should require validation, approval, and an audit trail.
        </span>
      </div>
      {saved && (
        <div className="success-toast">
          <CircleCheck size={18} /> Draft change saved for review.
          <button onClick={() => setSaved(false)}>
            <X size={15} />
          </button>
        </div>
      )}
      <Card className="table-card">
        <div className="toolbar">
          <label className="search field-search">
            <Search size={17} />
            <input placeholder="Search modes or categories…" />
          </label>
          <Select value="All categories" ariaLabel="Vehicle category">
            <option>All categories</option>
          </Select>
          <Badge tone="gray">4 reference entries</Badge>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Transportation mode</th>
                <th>Vehicle category</th>
                <th>Unit</th>
                <th>Current value</th>
                <th>Last reviewed</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {factors.map((f) => (
                <tr key={f.mode}>
                  <td>
                    <strong>{f.mode}</strong>
                  </td>
                  <td>{f.category}</td>
                  <td>
                    <code>{f.unit}</code>
                  </td>
                  <td>
                    <Badge tone="gray">{f.value}</Badge>
                  </td>
                  <td>{f.updated}</td>
                  <td>
                    <Badge>{f.status}</Badge>
                  </td>
                  <td>
                    <Button variant="ghost" onClick={() => setEditing(f.mode)}>
                      Review
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {editing && (
        <SidePanel
          title="Review emission factor"
          subtitle={editing}
          onClose={() => setEditing(null)}
        >
          <label className="form-field">
            <span>Transportation mode</span>
            <input value={editing} disabled />
          </label>
          <label className="form-field">
            <span>Emission factor value</span>
            <div className="input-suffix">
              <input placeholder="Enter approved value" />
              <b>kg CO₂e / pkm</b>
            </div>
            <small>
              Use only an approved official source. No value is pre-filled in
              this prototype.
            </small>
          </label>
          <label className="form-field">
            <span>Reference source</span>
            <input placeholder="Document title or approved reference" />
          </label>
          <label className="form-field">
            <span>Effective date</span>
            <input type="date" />
          </label>
          <label className="form-field">
            <span>Change justification</span>
            <textarea placeholder="Explain why this reference value is being updated…" />
          </label>
          <div className="panel-actions">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setEditing(null)
                setSaved(true)
              }}
            >
              Save draft
            </Button>
          </div>
        </SidePanel>
      )}
    </>
  )
}

function Analytics() {
  return (
    <>
      <PageHeader
        title="Environmental Analytics"
        description="Explore system-wide mobility and environmental performance."
      >
        <Button variant="secondary" icon={<Download size={16} />}>
          Export report
        </Button>
        <Button icon={<CalendarDays size={16} />}>
          Jan–Jun 2025 <ChevronDown size={14} />
        </Button>
      </PageHeader>
      <div className="sample-note">
        <CircleCheck size={16} />
        <span>
          Illustrative analytics for thesis demonstration. Export controls are
          non-production prototypes.
        </span>
      </div>
      <div className="analytics-kpis">
        <div>
          <span>Net CO₂ impact</span>
          <b>242.5 t saved</b>
          <small>
            <TrendingUp size={13} /> 13.8% improvement
          </small>
        </div>
        <div>
          <span>Average saving / trip</span>
          <b>0.33 kg CO₂e</b>
          <small>Across all recorded modes</small>
        </div>
        <div>
          <span>Low-carbon mode share</span>
          <b>72.4%</b>
          <small>
            <TrendingUp size={13} /> 4.1 percentage points
          </small>
        </div>
        <div>
          <span>Credits per kg saved</span>
          <b>10.0</b>
          <small>Illustrative issuance ratio</small>
        </div>
      </div>
      <div className="two-col analytics-main">
        <Card>
          <div className="card-head">
            <div>
              <h2>Emitted vs. saved</h2>
              <p>Monthly environmental impact · tonnes CO₂e</p>
            </div>
            <div className="inline-legend">
              <span>
                <i className="green" />
                Saved
              </span>
              <span>
                <i className="gray" />
                Emitted
              </span>
            </div>
          </div>
          <AreaChart dual />
        </Card>
        <Card>
          <div className="card-head">
            <div>
              <h2>Trip volume</h2>
              <p>Recorded trips by month · thousands</p>
            </div>
          </div>
          <BarChart />
        </Card>
      </div>
      <div className="three-col">
        <Card>
          <div className="card-head">
            <div>
              <h2>Mode comparison</h2>
              <p>Average CO₂e saved per trip</p>
            </div>
          </div>
          <div className="progress-list">
            {[
              ["Train", "1.84 kg", 92],
              ["Metro", "1.52 kg", 76],
              ["Bicycle", "1.16 kg", 58],
              ["Electric bus", "0.98 kg", 49],
              ["Walking", "0.39 kg", 20],
            ].map(([n, v, w]) => (
              <div key={n as string}>
                <span>
                  {n}
                  <b>{v}</b>
                </span>
                <i>
                  <em style={{ width: `${w}%` }} />
                </i>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <div className="card-head">
            <div>
              <h2>Credit issuance</h2>
              <p>Current reporting period</p>
            </div>
          </div>
          <div className="big-number">
            <CircleDollarSign size={25} />
            <b>1.08M</b>
            <span>credits issued</span>
          </div>
          <div className="split-stat">
            <span>
              Avg. per active user <b>28.6</b>
            </span>
            <span>
              Period change <b className="positive">+11.9%</b>
            </span>
          </div>
        </Card>
        <Card>
          <div className="card-head">
            <div>
              <h2>Voucher redemption</h2>
              <p>Monitoring summary</p>
            </div>
          </div>
          <div className="big-number">
            <Gift size={25} />
            <b>4,218</b>
            <span>vouchers redeemed</span>
          </div>
          <div className="split-stat">
            <span>
              Completion rate <b>94.2%</b>
            </span>
            <span>
              Period change <b className="positive">+6.5%</b>
            </span>
          </div>
        </Card>
      </div>
    </>
  )
}

function BarChart() {
  const bars = [48, 58, 51, 69, 77, 88]
  return (
    <div className="bar-chart">
      {bars.map((v, i) => (
        <div key={i}>
          <span className="bar-value">{v}k</span>
          <i style={{ height: `${v}%` }} />
          <small>{["Jan", "Feb", "Mar", "Apr", "May", "Jun"][i]}</small>
        </div>
      ))}
    </div>
  )
}

function VoucherCredits() {
  const [tab, setTab] = useState("Credit transactions")
  return (
    <>
      <PageHeader
        title="Voucher & Credits"
        description="Monitor credit issuance and voucher redemption across the platform."
      >
        <Button variant="secondary" icon={<Download size={16} />}>
          Export overview
        </Button>
        <Button icon={<CalendarDays size={16} />}>
          Last 30 days <ChevronDown size={14} />
        </Button>
      </PageHeader>
      <div className="sample-note">
        <CircleCheck size={16} />
        <span>
          Monitoring view only. Merchant voucher administration is not available
          in the government portal.
        </span>
      </div>
      <div className="metrics-grid four">
        <Metric
          label="Credits issued"
          value="4.29M"
          change="11.9%"
          icon={Zap}
        />
        <Metric
          label="Credits redeemed"
          value="1.86M"
          change="7.3%"
          icon={CircleDollarSign}
          tone="blue"
        />
        <Metric
          label="Vouchers redeemed"
          value="16,842"
          change="6.5%"
          icon={Gift}
          tone="purple"
        />
        <Metric
          label="Redemption success"
          value="94.2%"
          change="1.2%"
          icon={CircleCheck}
          tone="amber"
        />
      </div>
      <div className="two-col charts">
        <Card>
          <div className="card-head">
            <div>
              <h2>Credit transaction trend</h2>
              <p>Issued and redeemed credits · thousands</p>
            </div>
            <div className="inline-legend">
              <span>
                <i className="green" />
                Issued
              </span>
              <span>
                <i className="gray" />
                Redeemed
              </span>
            </div>
          </div>
          <AreaChart dual />
        </Card>
        <Card>
          <div className="card-head">
            <div>
              <h2>Voucher categories</h2>
              <p>Share of successful redemptions</p>
            </div>
          </div>
          <div className="category-list">
            {[
              ["Public transport", "6,482", 38],
              ["Retail rewards", "4,318", 26],
              ["Food & beverage", "3,576", 21],
              ["Community benefits", "2,466", 15],
            ].map(([n, v, w]) => (
              <div key={n as string}>
                <span>
                  <b>{n}</b>
                  <em>{v} redemptions</em>
                </span>
                <strong>{w}%</strong>
                <i>
                  <em style={{ width: `${w}%` }} />
                </i>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <Card className="table-card">
        <div className="tabs">
          {["Credit transactions", "Voucher redemptions"].map((t) => (
            <button
              className={tab === t ? "active" : ""}
              onClick={() => setTab(t)}
              key={t}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === "Credit transactions" ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Transaction ref.</th>
                  <th>Type</th>
                  <th>User reference</th>
                  <th>Credits</th>
                  <th>Related trip</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {trips.slice(0, 5).map((t, i) => (
                  <tr key={t.id}>
                    <td>
                      <strong className="link">CRD-{92014 - i}</strong>
                    </td>
                    <td>
                      <Badge tone="green">Trip earned</Badge>
                    </td>
                    <td>{t.user}</td>
                    <td className="positive">+{t.credits}</td>
                    <td>{t.id}</td>
                    <td>
                      <Badge>Completed</Badge>
                    </td>
                    <td>{t.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Redemption ref.</th>
                  <th>Category</th>
                  <th>User reference</th>
                  <th>Credits used</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u, i) => (
                  <tr key={u.id}>
                    <td>
                      <strong className="link">VCH-{31028 - i}</strong>
                    </td>
                    <td>
                      {
                        [
                          "Public transport",
                          "Retail rewards",
                          "Community benefits",
                          "Food & beverage",
                          "Public transport",
                        ][i]
                      }
                    </td>
                    <td>{u.id}</td>
                    <td>{[120, 250, 180, 90, 150][i]}</td>
                    <td>
                      <Badge tone={i === 3 ? "amber" : "green"}>
                        {i === 3 ? "Processing" : "Redeemed"}
                      </Badge>
                    </td>
                    <td>2{i} Jun 2025</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={1} setPage={() => {}} />
      </Card>
    </>
  )
}

function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        description="Government portal preferences and access information."
      />
      <div className="settings-grid">
        <Card>
          <div className="settings-row">
            <span className="settings-icon">
              <Bell size={19} />
            </span>
            <div>
              <h2>Notifications</h2>
              <p>Choose which operational updates appear in the portal.</p>
            </div>
            <Button variant="secondary">Manage</Button>
          </div>
        </Card>
        <Card>
          <div className="settings-row">
            <span className="settings-icon">
              <ShieldCheck size={19} />
            </span>
            <div>
              <h2>Access & permissions</h2>
              <p>
                Your role is Government Administrator · Read and export access.
              </p>
            </div>
            <Button variant="secondary">View access</Button>
          </div>
        </Card>
      </div>
    </>
  )
}

function SidePanel({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string
  subtitle: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div className="overlay" onMouseDown={onClose}>
      <aside className="side-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <div className="panel-body">{children}</div>
      </aside>
    </div>
  )
}
function DetailGrid({ items }: { items: string[][] }) {
  return (
    <div className="detail-grid">
      {items.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
    </div>
  )
}
function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar">
      {name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")}
    </span>
  )
}
function EmptyState({ title, text }: { title: string text: string }) {
  return (
    <div className="empty">
      <Search size={28} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  )
}
function Pagination({
  page,
  setPage,
}: {
  page: number
  setPage: (n: number) => void
}) {
  return (
    <div className="pagination">
      <span>Showing 1–6 of 1,284,630</span>
      <div>
        <button
          disabled={page === 1}
          onClick={() => setPage(Math.max(1, page - 1))}
        >
          <ChevronLeft size={16} />
        </button>
        {[1, 2, 3].map((n) => (
          <button
            className={page === n ? "active" : ""}
            key={n}
            onClick={() => setPage(n)}
          >
            {n}
          </button>
        ))}
        <span>…</span>
        <button onClick={() => setPage(page + 1)}>
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  )
}

export default function App() {
  const [page, setPage] = useState<Page>("Dashboard")
  const [mobileNav, setMobileNav] = useState(false)
  const [globalSearch, setGlobalSearch] = useState("")
  const content = useMemo(() => {
    if (page === "Dashboard")
      return <Dashboard goToTrips={() => setPage("Trip Records")} />
    if (page === "Trip Records") return <TripRecords />
    if (page === "User Management") return <UserManagement />
    if (page === "Emission Factors") return <EmissionFactors />
    if (page === "Environmental Analytics") return <Analytics />
    if (page === "Voucher & Credits") return <VoucherCredits />
    return <SettingsPage />
  }, [page])
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <div className="brand">
          <span className="brandmark">
            <Leaf size={21} />
          </span>
          <div>
            <b>GreenMove</b>
            <small>Government Portal</small>
          </div>
          <button className="mobile-close" onClick={() => setMobileNav(false)}>
            <X />
          </button>
        </div>
        <nav>
          {nav.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={page === label ? "active" : ""}
              onClick={() => {
                setPage(label)
                setMobileNav(false)
              }}
            >
              <Icon size={18} />
              <span>{label}</span>
              {page === label && <i />}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="secure">
            <ShieldCheck size={17} />
            <div>
              <b>Secure access</b>
              <small>Authorized personnel only</small>
            </div>
          </div>
          <small>Carbon Tracker · Prototype v1.0</small>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <button className="menu-btn" onClick={() => setMobileNav(true)}>
            <Menu />
          </button>
          <label className="search global">
            <Search size={18} />
            <input
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search portal…"
            />
            <kbd>⌘ K</kbd>
          </label>
          <div className="top-actions">
            <button className="notification">
              <Bell size={19} />
              <i />
            </button>
            <div className="admin">
              <Avatar name="Government Admin" />
              <div>
                <b>Government Admin</b>
                <small>Environmental Division</small>
              </div>
              <ChevronDown size={15} />
            </div>
          </div>
        </header>
        <main>{content}</main>
      </div>
    </div>
  )
}
