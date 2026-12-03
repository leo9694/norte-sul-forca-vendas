'use client';

import { Check, ChevronDown, Leaf, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';

export type CatalogFilterGroup = { id: number; name: string; parent: number; selectable: boolean };
type BrandFilter = { kind: 'brand'; brands: string[]; brand: string; onApply: (brand: string) => void };
type GroupFilter = { kind: 'group'; groups: CatalogFilterGroup[]; selected: number[]; brand: string; onApply: (groups: number[]) => void };

export function CatalogProductFilter(props: (BrandFilter | GroupFilter) & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [pendingBrand, setPendingBrand] = useState(props.brand);
  const [pendingGroups, setPendingGroups] = useState(props.kind === 'group' ? props.selected : []);
  const [expanded, setExpanded] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const groups = props.kind === 'group' ? props.groups : null;
  const tree = useMemo(() => {
    const ids = new Set(groups?.map(node => node.id));
    const children = new Map<number, CatalogFilterGroup[]>();
    for (const node of groups ?? []) {
      const parent = ids.has(node.parent) && node.parent !== node.id ? node.parent : 0;
      const siblings = children.get(parent) ?? [];
      siblings.push(node);
      children.set(parent, siblings);
    }
    return children;
  }, [groups]);

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => { if (modal?.open) modal.close(); };
  }, []);

  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  const term = normalize(query);
  const branchMatches = (node: CatalogFilterGroup, path: ReadonlySet<number>): boolean =>
    !term || normalize(`${node.name} ${node.id}`).includes(term) || (tree.get(node.id) ?? []).some(child =>
      !path.has(child.id) && branchMatches(child, new Set([...path, child.id])));

  const selectableIds = (node: CatalogFilterGroup, path: ReadonlySet<number>): number[] => [
    ...(node.selectable ? [node.id] : []),
    ...(tree.get(node.id) ?? []).flatMap(child => path.has(child.id) ? [] : selectableIds(child, new Set([...path, child.id]))),
  ];

  const renderBranch = (node: CatalogFilterGroup, depth = 0, path = new Set([node.id])): ReactNode => {
    if (!branchMatches(node, path)) return null;
    const children = (tree.get(node.id) ?? []).filter(child => !path.has(child.id));
    const open = expanded.includes(node.id) || Boolean(term);
    const ids = selectableIds(node, path);
    const checked = ids.length > 0 && ids.every(id => pendingGroups.includes(id));
    const toggle = () => setPendingGroups(current => checked
      ? current.filter(id => !ids.includes(id))
      : [...new Set([...current, ...ids])]);
    return <div className="group-tree-branch" key={node.id}>
      <div className="group-tree-row" style={{ paddingLeft: `${Math.min(depth, 5) * 22 + 6}px` }}>
        {children.length ? <button type="button" className="tree-toggle" aria-expanded={open}
          aria-label={open ? 'Recolher grupo' : 'Expandir grupo'}
          onClick={() => setExpanded(current => current.includes(node.id) ? current.filter(id => id !== node.id) : [...current, node.id])}>
          <ChevronDown className={open ? '' : 'collapsed'} size={19} />
        </button> : <span className="tree-spacer" />}
        <button type="button" className="group-tree-label" disabled={!ids.length} onClick={toggle}><span>{node.name}</span><small>Cód. {node.id}</small></button>
        <input type="checkbox" checked={checked} disabled={!ids.length} aria-label={`Selecionar ${node.name}`} onChange={toggle} />
      </div>
      {open && children.map(child => renderBranch(child, depth + 1, new Set([...path, child.id])))}
    </div>;
  };

  const roots = (tree.get(0) ?? []).filter(node => branchMatches(node, new Set([node.id])));
  return <dialog ref={dialog} className={`catalog-facet-dialog ${props.kind}-filter-modal`} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); props.onClose(); }}>
    <header>
      <div><span className="eyebrow">Filtrar produtos</span><h2 id={title}>{props.kind === 'brand' ? 'Marca' : 'Filtrar por grupo'}</h2>
        {props.kind === 'group' && <p>Selecione um ou mais grupos. Os níveis seguem a hierarquia cadastrada no Sankhya.</p>}</div>
      <button type="button" className="modal-close" aria-label="Fechar filtro" onClick={props.onClose}><X size={20} /></button>
    </header>
    {props.kind === 'brand' ? <>
      <div className="brand-filter-list">
        {['', ...props.brands].map(brand => <button type="button" key={brand} className={pendingBrand === brand ? 'selected' : ''}
          aria-pressed={pendingBrand === brand} onClick={() => setPendingBrand(brand)}>
          <span>{brand || 'Todas as marcas'}</span>{pendingBrand === brand && <Check size={19} />}
        </button>)}
      </div>
      <footer><button type="button" className="secondary" onClick={props.onClose}>Cancelar</button>
        <button type="button" className="primary" onClick={() => props.onApply(pendingBrand)}>Aplicar</button></footer>
    </> : <>
      {props.brand && <div className="active-brand-filter"><Leaf size={16} /> Marca: <strong>{props.brand}</strong></div>}
      <label className="search-box group-search"><Search size={20} aria-hidden="true" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Procurar grupo..." aria-label="Procurar grupo" /></label>
      <div className="group-tree">{roots.length ? roots.map(node => renderBranch(node)) : <div className="empty-state">{term ? 'Nenhum grupo encontrado.' : 'Nenhum grupo disponível para esta marca e tabela.'}</div>}</div>
      <footer><span>{pendingGroups.length} {pendingGroups.length === 1 ? 'grupo selecionado' : 'grupos selecionados'}</span>
        <div className="modal-actions"><button type="button" className="secondary" onClick={props.onClose}>Cancelar</button>
          <button type="button" className="primary" onClick={() => props.onApply(pendingGroups)}>Aplicar filtros</button></div>
      </footer>
    </>}
  </dialog>;
}
