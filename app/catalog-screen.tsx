'use client';

import { Box, LoaderCircle, PackageCheck, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadedOrderCatalog } from './order-catalog';
import { CatalogProductFilter } from './catalog-product-filter';
import { queueCatalogPhoto } from './catalog-photo-queue';
import type { OfflineRow, OfflineSnapshot } from './offline-store';

const pageSize = 24;
const collator = new Intl.Collator('pt-BR');
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const units = new Intl.NumberFormat('pt-BR');
const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();

export function catalogOptions(snapshot: OfflineSnapshot, onlineOptions: OfflineRow[] = []) {
  const labels = new Map(snapshot.partnerCompanies?.map(row => [Number(row.CODEMP), String(row.NOMEFANTASIA || '')]));
  const companies = new Map<number, { name: string; tables: Map<number, string> }>();
  for (const row of [...snapshot.tables, ...onlineOptions]) {
    const company = Number(row.CODEMP ?? 1), table = Number(row.CODTAB);
    if (!(company > 0) || row.CODTAB == null || !Number.isInteger(table) || table < 0) continue;
    const entry = companies.get(company) ?? { name: labels.get(company) || `Empresa ${company}`, tables: new Map() };
    if (row.NOMEFANTASIA) entry.name = String(row.NOMEFANTASIA);
    entry.tables.set(table, String(row.NOMETAB || `Tabela ${table}`));
    companies.set(company, entry);
  }
  return [...companies].sort((a,b) => a[0] - b[0]).map(([id, company]) => ({
    id, name: company.name, tables: [...company.tables].sort((a,b) => collator.compare(a[1], b[1])),
  }));
}

type CatalogProduct = NonNullable<ReturnType<typeof loadedOrderCatalog>>[number] & OfflineRow;
type Group = { name: string; parent: number };

export function catalogGroupIndex(snapshot: Pick<OfflineSnapshot, 'productGroups'>) {
  return new Map<number, Group>((snapshot.productGroups ?? []).map(row => [
    Number(row.CODGRUPOPROD), { name: String(row.DESCRGRUPOPROD || ''), parent: Number(row.CODGRUPAI || 0) },
  ]));
}

function groupBranch(id: number, groups: Map<number, Group>) {
  const branch = new Set<number>();
  while (id > 0 && !branch.has(id)) {
    branch.add(id);
    id = groups.get(id)?.parent ?? 0;
  }
  return branch;
}

export function filterCatalog(rows: CatalogProduct[], filters: { brand: string; groups: number[]; search: string; showOutOfStock: boolean }) {
  const tokens = normalize(filters.search).split(/\s+/).filter(Boolean);
  return rows.filter(row => {
    if (!(row.VLRVENDA > 0) || (!filters.showOutOfStock && !(row.DISPONIVEL > 0))) return false;
    if (filters.brand && normalize(row.MARCA) !== normalize(filters.brand)) return false;
    if (filters.groups.length && !filters.groups.includes(Number(row.CODGRUPOPROD))) return false;
    const text = normalize(`${row.CODPROD} ${row.DESCRPROD} ${row.REFERENCIA ?? ''}`);
    return tokens.every(token => text.includes(token));
  });
}

type OnlineCatalog = { company: number; table: number; rows: CatalogProduct[]; groups: OfflineRow[] };

async function fetchCatalog<T>(params: string, signal: AbortSignal, timeout = 45_000): Promise<T> {
  const response = await fetch(`/api/sankhya/catalog${params}`, {
    cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Não foi possível consultar o catálogo.');
  return result as T;
}

function CatalogPhoto({ product, name }: { product: number; name: string }) {
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'unavailable'>('loading');
  const [retry, setRetry] = useState(0);
  const [src, setSrc] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let current: AbortController | undefined;
    let objectUrl = '';
    let finished = false;
    let observer: IntersectionObserver | undefined;
    const stop = () => {
      current?.abort();
      current = undefined;
    };
    const request = () => {
      if (current || finished) return;
      const controller = new AbortController();
      current = controller;
      const {signal} = controller;
      queueCatalogPhoto(signal, async () => {
        if (signal.aborted) return;
        try {
          const response = await fetch(`/api/sankhya/product-image?product=${product}`, {
            signal, cache:retry ? 'reload' : 'default',
          });
          if (signal.aborted) return;
          if (response.status === 404) { setState('missing'); return; }
          if (!response.ok) throw new Error('Foto indisponível');
          const blob = await response.blob();
          if (signal.aborted) return;
          if (!blob.size) throw new Error('Foto vazia');
          objectUrl = URL.createObjectURL(blob);
          setSrc(objectUrl);
        } catch {
          if (!signal.aborted) setState('unavailable');
        } finally {
          if (!signal.aborted) {
            finished = true;
            observer?.disconnect();
          }
        }
      }, retry > 0);
    };
    if (!card.current || typeof IntersectionObserver === 'undefined') request();
    else {
      observer = new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1];
        if (entry?.isIntersecting && entry.intersectionRatio > 0) request();
        else if (!finished) stop();
      }, {threshold:0.01});
      observer.observe(card.current);
    }
    return () => {
      finished = true;
      observer?.disconnect();
      stop();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [product, retry]);
  useEffect(() => {
    if (previewOpen && !preview.current?.open) preview.current?.showModal();
  }, [previewOpen]);

  return <>
    <div ref={card} className="catalog-product-image" data-photo-state={state}>
      <Box size={27} aria-hidden="true" />
      {state === 'loading' && <span className="catalog-photo-spinner" aria-hidden="true" />}
      {state === 'missing' && <span className="catalog-photo-status">Sem foto disponível</span>}
      {state === 'unavailable' && <button type="button" className="catalog-photo-retry" onClick={() => { setSrc(''); setState('loading'); setRetry(value => value + 1); }}>Recarregar foto</button>}
      {src && (state === 'loading' || state === 'ready') && <button type="button" className="catalog-photo-open" disabled={state !== 'ready'}
        aria-label={`Ampliar foto de ${name}`} onClick={() => setPreviewOpen(true)}>
        <img src={src} alt="" decoding="async" onLoad={() => setState('ready')} onError={() => setState('unavailable')} />
      </button>}
    </div>
    {state === 'ready' && previewOpen && <dialog ref={preview} className="catalog-photo-dialog" aria-label={`Foto de ${name}`} onClose={() => setPreviewOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) preview.current?.close(); }}>
      <div className="catalog-photo-preview">
        <header><strong>{name}</strong><button type="button" className="icon-button" aria-label="Fechar foto" onClick={() => preview.current?.close()}><X size={20} /></button></header>
        <img src={src} alt={name} decoding="async" />
      </div>
    </dialog>}
  </>;
}

export function CatalogScreen({ snapshot, online, mobileBrand }: { snapshot: OfflineSnapshot; online: boolean; mobileBrand: ReactNode }) {
  const localOptions = useMemo(() => catalogOptions(snapshot), [snapshot]);
  const [onlineOptions, setOnlineOptions] = useState<OfflineRow[]>([]);
  const [optionsError, setOptionsError] = useState('');
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [remote, setRemote] = useState<{ key: string; data?: OnlineCatalog; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [companyId, setCompanyId] = useState<number>();
  const [tableId, setTableId] = useState<number>();
  const [brand, setBrand] = useState('');
  const [selectedGroups, setSelectedGroups] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const [filterPanel, setFilterPanel] = useState<'brand' | 'group' | null>(null);
  const [showOutOfStock, setShowOutOfStock] = useState(false);
  const [hideImages, setHideImages] = useState(false);
  const options = useMemo(() => online && onlineOptions.length ? catalogOptions(snapshot, onlineOptions) : localOptions, [snapshot, online, onlineOptions, localOptions]);
  const company = options.find(row => row.id === companyId) ?? options.find(row => row.id === localOptions[0]?.id) ?? options[0];
  const table = company && (companyId === undefined || company.id === companyId) ? company.tables.find(row => row[0] === tableId) : undefined;
  const selectedCompany = company?.id, selectedTable = table?.[0];
  const localRows = useMemo<CatalogProduct[] | null>(() => selectedCompany !== undefined && selectedTable !== undefined
    ? loadedOrderCatalog(snapshot, selectedCompany, selectedTable) : null, [snapshot, selectedCompany, selectedTable]);
  const remoteKey = online && !localRows && selectedCompany !== undefined && selectedTable !== undefined
    ? `${selectedCompany}:${selectedTable}:${attempt}` : null;
  const currentRemote = remoteKey && remote?.key === remoteKey ? remote : null;
  const rows = localRows ?? currentRemote?.data?.rows ?? null;
  const groupIndex = useMemo(() => catalogGroupIndex(currentRemote?.data ? { productGroups: currentRemote.data.groups } : snapshot), [snapshot, currentRemote?.data]);

  useEffect(() => {
    if (!online) {
      setOnlineOptions([]);
      setOptionsError('');
      setOptionsLoading(false);
      setRemote(null);
      setBrand('');
      setSelectedGroups([]);
      setFilterPanel(null);
      setLimit(pageSize);
      return;
    }
    const controller = new AbortController();
    setOptionsError('');
    setOptionsLoading(true);
    void fetchCatalog<{ options: OfflineRow[] }>('', controller.signal, 12_000)
      .then(result => { if (!controller.signal.aborted) setOnlineOptions(result.options); })
      .catch(() => { if (!controller.signal.aborted) setOptionsError('Não foi possível listar mais empresas e tabelas.'); })
      .finally(() => { if (!controller.signal.aborted) setOptionsLoading(false); });
    return () => controller.abort();
  }, [online, optionsAttempt]);

  useEffect(() => {
    if (!remoteKey) return;
    const controller = new AbortController();
    setRemote(null);
    void fetchCatalog<OnlineCatalog>(`?company=${selectedCompany}&table=${selectedTable}`, controller.signal)
      .then(data => { if (!controller.signal.aborted) setRemote({ key: remoteKey, data }); })
      .catch(error => { if (!controller.signal.aborted) setRemote({ key: remoteKey, error: error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'A consulta demorou demais.' }); });
    return () => controller.abort();
  }, [remoteKey, selectedCompany, selectedTable]);
  const available = useMemo(() => {
    const brands = new Map<string, string>(), groups = new Set<number>(), leafGroups = new Set<number>();
    for (const row of rows ?? []) {
      if (!(row.VLRVENDA > 0)) continue;
      const name = String(row.MARCA ?? '').trim();
      if (name) brands.set(normalize(name), name);
      if (brand && normalize(brand) !== normalize(name)) continue;
      const leaf = Number(row.CODGRUPOPROD);
      leafGroups.add(leaf);
      for (const id of groupBranch(leaf, groupIndex)) groups.add(id);
    }
    return { brands: [...brands.values()].sort(collator.compare),
      groups: [...groups].map(id => ({ id, name: groupIndex.get(id)?.name || `Grupo ${id}`, parent: groupIndex.get(id)?.parent ?? 0, selectable: leafGroups.has(id) })).sort((a,b) => collator.compare(a.name,b.name)) };
  }, [rows, groupIndex, brand]);
  const filtered = useMemo(() => filterCatalog(rows ?? [], {brand, groups: selectedGroups, search, showOutOfStock}), [rows, brand, selectedGroups, search, showOutOfStock]);
  const resetFilters = () => { setBrand(''); setSelectedGroups([]); setFilterPanel(null); setLimit(pageSize); };

  return <div className="page catalog-page">
    <header className="desktop-header"><h1>Catálogo</h1></header>
    <header className="mobile-header">{mobileBrand}<div className="page-title"><h1>Catálogo</h1></div></header>
    {optionsError && online && <p className="catalog-source" role="status">{optionsError} <button type="button" className="secondary" onClick={() => setOptionsAttempt(value => value + 1)}>Tentar novamente</button></p>}
    {!company ? <p className="empty-state">{online && optionsLoading ? 'Consultando empresas e tabelas…' : online && optionsError ? 'Nenhuma tabela salva disponível.' : online ? 'Nenhuma tabela disponível.' : 'Nenhuma tabela disponível na sua carga.'}</p> : <>
      <section className="catalog-filters" aria-label="Filtros do catálogo">
        <label>Empresa<select value={company.id} onChange={event => {setCompanyId(Number(event.target.value));setTableId(undefined);resetFilters();}}>
          {options.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        <label>Tabela de preço<select value={selectedTable ?? ''} onChange={event => {
          setCompanyId(company.id);
          setTableId(event.target.value === '' ? undefined : Number(event.target.value));
          setSearch('');
          resetFilters();
        }}>
          <option value="">Selecione a tabela de preço</option>
          {company.tables.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <div className="product-filter-tabs catalog-filter-tabs" role="group" aria-label="Marca e grupo dos produtos">
          <button type="button" className={brand ? 'active' : ''} aria-haspopup="dialog" disabled={!rows} onClick={() => setFilterPanel('brand')}>Marca{brand && <span className="filter-active-dot" />}</button>
          <span />
          <button type="button" className={selectedGroups.length ? 'active' : ''} aria-haspopup="dialog" disabled={!rows} onClick={() => setFilterPanel('group')}>Grupo{selectedGroups.length > 0 && <small>{selectedGroups.length}</small>}</button>
        </div>
        <div className="catalog-search search-box"><Search size={18} aria-hidden="true" /><input aria-label="Buscar produto no catálogo" placeholder="Buscar por nome ou código" disabled={!rows} value={search} onChange={event => {setSearch(event.target.value);setLimit(pageSize);}} /></div>
        <div className="catalog-view-options" role="group" aria-label="Exibição do catálogo">
          <label><input type="checkbox" checked={showOutOfStock} onChange={event => {setShowOutOfStock(event.target.checked);setLimit(pageSize);}} /> Mostrar itens sem estoque</label>
          <label><input type="checkbox" checked={hideImages} onChange={event => setHideImages(event.target.checked)} /> Ocultar imagens</label>
        </div>
        {(brand || selectedGroups.length > 0) && <div className="product-filter-actions catalog-filter-actions"><button type="button" onClick={resetFilters}><X size={14} aria-hidden="true" /> Limpar filtros</button></div>}
      </section>
      {rows && filterPanel === 'brand' && <CatalogProductFilter kind="brand" brands={available.brands} brand={brand} onClose={() => setFilterPanel(null)}
        onApply={next => { if (next !== brand) setSelectedGroups([]); setBrand(next); setLimit(pageSize); setFilterPanel(null); }} />}
      {rows && filterPanel === 'group' && <CatalogProductFilter kind="group" groups={available.groups} selected={selectedGroups} brand={brand} onClose={() => setFilterPanel(null)}
        onApply={next => {setSelectedGroups(next);setLimit(pageSize);setFilterPanel(null);}} />}
      {table && <p className="catalog-source">{localRows ? 'Dados da carga salva' : remoteKey ? 'Consulta online' : 'Dados não salvos neste aparelho'}</p>}
      {!table ? <p className="empty-state">Escolha uma tabela de preço para ver os produtos.</p> :
        remoteKey && !currentRemote ? <div className="empty-state" role="status"><LoaderCircle className="spin" /> Consultando produtos no Sankhya…</div> :
        currentRemote?.error ? <div className="global-error catalog-source" role="alert">{currentRemote.error} <button type="button" className="secondary" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></div> :
        rows === null ? <p className="empty-state">Atualize a carga na aba Mais para consultar esta tabela.</p> :
        !filtered.length ? <p className="empty-state">Nenhum produto encontrado nesta tabela.</p> :
        <section aria-label="Produtos do catálogo">
          <p className="catalog-count" aria-live="polite">{units.format(filtered.length)} {filtered.length === 1 ? 'produto' : 'produtos'}</p>
          <div className="catalog-grid">{filtered.slice(0,limit).map(product => <article className="catalog-product" key={product.CODPROD}>
            {!hideImages && (online ? <CatalogPhoto product={product.CODPROD} name={product.DESCRPROD} /> :
              <div className="catalog-product-image"><Box size={27} aria-hidden="true" /></div>)}
            <div className="catalog-product-info">
              <small>Cód. {product.CODPROD}{product.MARCA && product.MARCA !== 'SEM MARCA' ? ` · ${product.MARCA}` : ''}</small>
              <h2>{product.DESCRPROD}</h2>
              <span className={`catalog-stock${product.DISPONIVEL > 0 ? '' : ' out'}`}>{product.DISPONIVEL > 0 ? <><PackageCheck size={14} aria-hidden="true" />{units.format(product.DISPONIVEL)} em estoque</> : 'Sem estoque'}</span>
              <div className="catalog-price"><strong>{money.format(product.VLRVENDA)}</strong>{product.CODVOL && <span> / {product.CODVOL}</span>}</div>
            </div>
          </article>)}</div>
          {filtered.length > limit && <div className="catalog-more"><button type="button" className="secondary" onClick={() => setLimit(value => value + pageSize)}>Mostrar mais</button></div>}
        </section>}
    </>}
  </div>;
}
