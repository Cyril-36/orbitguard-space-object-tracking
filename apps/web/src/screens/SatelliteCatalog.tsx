/* OrbitGuard — Satellites catalog */
import React, { useState, useMemo } from 'react';
import { OG } from '../lib/mockData';
import type { OGData, SpaceObject } from '../lib/mockData';
import { Btn, Panel, EmptyState, RiskChip, TypeTag, CountryTag } from '../components/primitives';
import { Icon } from '../components/Icon';
import type { NavFn } from '../App';

interface SatelliteCatalogProps {
  data?: OGData;
  nav: NavFn;
}

type CatalogSort = { k: keyof SpaceObject; dir: 1 | -1 };

interface SortHeaderProps {
  column: keyof SpaceObject;
  children: React.ReactNode;
  num?: boolean;
  sort: CatalogSort;
  onSort: (column: keyof SpaceObject) => void;
}

function SortHeader({ column, children, num, sort, onSort }: SortHeaderProps) {
  return (
    <th className={'sortable' + (num ? ' num' : '')} onClick={() => onSort(column)}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexDirection: num ? 'row-reverse' : 'row' }}>
        {children}
        {sort.k === column && <Icon name={sort.dir === 1 ? 'arrowU' : 'arrowD'} size={11} />}
      </span>
    </th>
  );
}

export function SatelliteCatalog({ data, nav }: SatelliteCatalogProps) {
  const O = data ?? OG;
  const f = O.fmt;
  const [q, setQ] = useState('');
  const [orbit, setOrbit] = useState('ALL');
  const [type, setType] = useState('ALL');
  const [sort, setSort] = useState<CatalogSort>({ k: 'risk', dir: -1 });
  const [page, setPage] = useState(0);
  const PER = 12;

  const filtered = useMemo(() => {
    let r = O.objects.filter(o =>
      (orbit === 'ALL' || o.orbit === orbit) &&
      (type === 'ALL' || o.type === type) &&
      (!q || o.name.toLowerCase().includes(q.toLowerCase()) || String(o.norad).includes(q))
    );
    r = r.slice().sort((a, b) => {
      const av = a[sort.k] as string | number;
      const bv = b[sort.k] as string | number;
      return (av > bv ? 1 : av < bv ? -1 : 0) * sort.dir;
    });
    return r;
  }, [O.objects, q, orbit, type, sort]);

  const pages = Math.ceil(filtered.length / PER);
  const rows = filtered.slice(page * PER, page * PER + PER);
  const setSortK = (k: keyof SpaceObject) => {
    setSort(s => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }));
    setPage(0);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>Catalog</div>
          <h1>Space Objects</h1>
        </div>
        <span className="sub" style={{ marginLeft: 4, marginBottom: 3 }}>
          {f.int(O.counts.tracked)} tracked · {f.int(filtered.length)} matching
        </span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Btn sm variant="ghost" icon="download">Export</Btn>
        </div>
      </div>

      <Panel noBody>
        {/* filter toolbar */}
        <div style={{ display: 'flex', gap: 10, padding: 12, borderBottom: '1px solid var(--line-soft)', alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="search" style={{ maxWidth: 300, flex: '1 1 240px' }}>
            <Icon name="search" size={15} />
            <input
              placeholder="Search name or NORAD ID…"
              value={q}
              onChange={e => { setQ(e.target.value); setPage(0); }}
            />
          </div>
          <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <span className="eyebrow">Orbit</span>
            <select className="selectx" value={orbit} onChange={e => { setOrbit(e.target.value); setPage(0); }}>
              {['ALL', 'LEO', 'MEO', 'GEO', 'HEO', 'SSO', 'UNKNOWN'].map(o => <option key={o}>{o}</option>)}
            </select>
          </div>
          <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <span className="eyebrow">Type</span>
            <select className="selectx" value={type} onChange={e => { setType(e.target.value); setPage(0); }}>
              {['ALL', 'Payload', 'Rocket Body', 'Debris', 'Unknown'].map(o => <option key={o}>{o}</option>)}
            </select>
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon="search" title="No matching objects" body="Adjust the filters or search query to widen results." />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl">
              <thead>
                <tr>
                  <SortHeader column="name" sort={sort} onSort={setSortK}>Object</SortHeader>
                  <SortHeader column="norad" sort={sort} onSort={setSortK}>NORAD</SortHeader>
                  <th>Type</th>
                  <SortHeader column="orbit" sort={sort} onSort={setSortK}>Orbit</SortHeader>
                  <th>Country</th>
                  <SortHeader column="alt" sort={sort} onSort={setSortK} num>Alt (km)</SortHeader>
                  <SortHeader column="vel" sort={sort} onSort={setSortK} num>Vel (km/s)</SortHeader>
                  <SortHeader column="risk" sort={sort} onSort={setSortK} num>Risk</SortHeader>
                </tr>
              </thead>
              <tbody>
                {rows.map(o => (
                  <tr key={o.id} onClick={() => nav('satellite', o)}>
                    <td>
                      <span className="name">{o.name}</span>
                      {o.anomaly && <span title="Anomaly flagged" style={{ marginLeft: 7, color: 'var(--risk-high)' }}>●</span>}
                    </td>
                    <td className="mono">{o.norad}</td>
                    <td><TypeTag type={o.type} /></td>
                    <td className="mono">{o.orbit}</td>
                    <td><CountryTag c={o.country} /></td>
                    <td className="num mono">{o.alt.toFixed(0)}</td>
                    <td className="num mono">{o.vel.toFixed(2)}</td>
                    <td className="num"><RiskChip level={O.riskLevel(o.risk)} score={o.risk} showScore /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* pagination */}
        {rows.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 12 }}>
            <span className="mono" style={{ fontSize: 11, color: 'var(--tx-2)' }}>
              Page {page + 1} / {pages} · {PER} per page
            </span>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              <Btn sm variant="ghost" icon="chevL" disabled={page === 0} onClick={() => setPage(p => Math.max(0, p - 1))}>Prev</Btn>
              <Btn sm variant="ghost" iconR="chevR" disabled={page >= pages - 1} onClick={() => setPage(p => Math.min(pages - 1, p + 1))}>Next</Btn>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
