"use client";

import { useEffect, useId, useRef, useState } from 'react';
import { Building2, ClipboardList, Copy, FileText, LoaderCircle, MapPin, MoreVertical, Phone, Plus, UserRound, X } from 'lucide-react';
import { clientDetailDate, clientOrderHistory, filterClientOrderDates, type ClientDetailRow, type ClientDetails } from './client-details-model';
import { readClientDetails, saveClientDetails } from './client-details-store';
import { canDownloadOrderNfe, isOrderBilled, orderConferenceLabel } from './order-status';
import { OrderActionsMenu } from './order-actions-menu';
import { fetchOrderPdf, openPdfTab, PDF_POPUP_ERROR } from './pdf-preview';

const tabs = [
  { label:'Perfil', Icon:UserRound }, { label:'Contatos', Icon:Phone },
  { label:'Endereço', Icon:MapPin }, { label:'Pedidos', Icon:ClipboardList },
];
const currency = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function Info({ label, value }: { label: string; value: string | number | null | undefined }) {
  const missing=value==null||value==='';
  return <div className="client-detail-field"><dt>{label}</dt><dd title={missing?'Não informado':undefined}>{missing?'—':String(value)}</dd></div>;
}

export function ClientDetailsPanel({ client, orders, userId, sessionSellerId, sellerId, online, onClose, onCreateOrder, onDuplicateOrder }: {
  client: ClientDetailRow; orders: ClientDetailRow[]; userId: number; sessionSellerId: number; sellerId: number; online: boolean; onClose: () => void;
  onCreateOrder?: () => void;
  onDuplicateOrder?: (orderId: number, signal: AbortSignal) => Promise<void>;
}) {
  const [tab, setTab] = useState(0);
  const [details, setDetails] = useState<ClientDetails | null>(null);
  const [loading, setLoading] = useState(online);
  const [error, setError] = useState('');
  const [cacheError, setCacheError] = useState('');
  const [retry, setRetry] = useState(0);
  const [dateField, setDateField] = useState<'DTNEG' | 'DTFAT'>('DTNEG');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [actionOrder, setActionOrder] = useState<number | null>(null);
  const [orderActionError, setOrderActionError] = useState('');
  const [orderActionBusy, setOrderActionBusy] = useState(false);
  const duplicationRequest = useRef<AbortController | null>(null);
  useEffect(() => () => duplicationRequest.current?.abort(), []);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  const partnerId = Number(client.CODPARC);
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  useEffect(() => {
    let cancelled = false, networkFinished = false;
    const controller = new AbortController();
    setLoading(online); setError(''); setCacheError('');
    void readClientDetails(userId, sellerId, partnerId).then(cached => {
      if (!cancelled && !networkFinished && cached && Number(cached.client.CODPARC) === partnerId) setDetails(cached);
    }).catch(() => {});
    if (online) void (async () => {
      try {
        const response = await fetch(`/api/sankhya/clients?kind=details&partner=${partnerId}&seller=${sellerId}`, {
          cache: 'no-store', signal: controller.signal,
          headers: { 'X-FV-User-Id': String(userId), 'X-FV-Seller-Id': String(sessionSellerId) },
        });
        const body = await response.json();
        if (cancelled) return;
        if (!response.ok) {
          if ([401, 403, 404, 409].includes(response.status)) { networkFinished = true; setDetails(null); }
          throw new Error(body.error || 'Não foi possível atualizar os dados do cliente.');
        }
        if (Number(body.client?.CODPARC) !== partnerId || !Array.isArray(body.contacts) || !Array.isArray(body.orders)) throw new Error('O servidor retornou dados incompletos do cliente.');
        networkFinished = true; setDetails(body);
        try { await saveClientDetails(userId, sellerId, partnerId, body); }
        catch { if (!cancelled) setCacheError('Dados carregados, mas não foi possível guardar esta consulta para uso offline.'); }
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : 'Não foi possível consultar o cliente.'); }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; controller.abort(); };
  }, [userId, sessionSellerId, sellerId, partnerId, online, retry]);

  const profile = details?.client || client;
  const history = filterClientOrderDates(clientOrderHistory(details?.orders || orders, partnerId), dateField, dateFrom, dateTo);
  const openInvoice = async (orderId: number) => {
    setActionOrder(null);
    setOrderActionError('');
    const pdfTab = openPdfTab();
    if (!pdfTab) { setOrderActionError(PDF_POPUP_ERROR); return; }
    setOrderActionBusy(true);
    try { pdfTab.show(await fetchOrderPdf(orderId, 'danfe')); }
    catch (error) { pdfTab.close(); setOrderActionError(error instanceof Error ? error.message : 'Não foi possível abrir a NF-e.'); }
    finally { setOrderActionBusy(false); }
  };
  const duplicate = async (orderId: number) => {
    if (!onDuplicateOrder || duplicationRequest.current) return;
    const controller = new AbortController();
    duplicationRequest.current = controller;
    setActionOrder(null);
    setOrderActionError('');
    setOrderActionBusy(true);
    try { await onDuplicateOrder(orderId, controller.signal); }
    catch (error) { if (!controller.signal.aborted) setOrderActionError(error instanceof Error ? error.message : 'Não foi possível consultar o pedido.'); }
    finally { duplicationRequest.current = null; if (!controller.signal.aborted) setOrderActionBusy(false); }
  };
  return <dialog ref={dialogRef} className="client-details-panel" aria-labelledby={`${id}-title`} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <span className="client-avatar"><Building2 size={22} aria-hidden="true" /></span>
      <div><h2 id={`${id}-title`}>{profile.NOMEPARC}</h2><small className="client-detail-code">Cód. {partnerId}</small></div>
      {onCreateOrder && <button type="button" className="primary client-detail-create-order" onClick={onCreateOrder}><Plus size={16} aria-hidden="true" /> Criar pedido</button>}
      <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar informações do cliente" autoFocus><X size={20} aria-hidden="true" /></button>
    </header>
    <div className="client-detail-tabs" role="tablist" aria-label="Informações do cliente">{tabs.map(({label, Icon}, index) => <button key={label} type="button" role="tab" id={`${id}-tab-${index}`} aria-controls={`${id}-content-${index}`} aria-selected={tab === index} tabIndex={tab === index ? 0 : -1} onClick={() => setTab(index)} onKeyDown={event => {
      const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
      if (next !== null) { event.preventDefault(); setTab(next); document.getElementById(`${id}-tab-${next}`)?.focus(); }
    }}><Icon size={15} aria-hidden="true" />{label}</button>)}</div>
    <div className="client-details-body">
      {loading ? <p className="client-detail-status client-detail-banner" role="status"><LoaderCircle size={16} className="spin" /> Atualizando dados…</p> : !online && <p className="client-detail-status client-detail-banner">Dados salvos neste aparelho{details ? ` · ${new Date(details.savedAt).toLocaleString('pt-BR')}` : ''}</p>}
      {error && <div className="global-error" role="alert">{error} <button type="button" className="secondary" onClick={() => setRetry(n => n + 1)}>Tentar novamente</button></div>}
      {cacheError && <p className="client-detail-status" role="status">{cacheError}</p>}
      {tabs.map((_, index) => <section key={index} role="tabpanel" hidden={tab !== index} id={`${id}-content-${index}`} aria-labelledby={`${id}-tab-${index}`} tabIndex={0}>
        {index === 0 && <div className="client-detail-sections client-detail-profile">
          <div className="client-detail-card"><h3>Cadastro</h3><dl className="client-detail-grid">
            <Info label="Razão social" value={profile.RAZAOSOCIAL} />
            <Info label="Tipo de pessoa" value={profile.TIPPESSOA === 'J' ? 'Pessoa jurídica' : profile.TIPPESSOA === 'F' ? 'Pessoa física' : null} />
            <Info label="CPF / CNPJ" value={profile.CGCCPF} /><Info label="Inscrição estadual" value={profile.INSCESTAD} />
          </dl></div>
          <div className="client-detail-card"><h3>Comercial</h3><dl className="client-detail-grid">
            <Info label="Vendedor" value={profile.VENDEDOR || profile.CODVEND} /><Info label="Perfil principal" value={profile.PERFIL} />
            <Info label="Tabela de preço" value={client.CODTAB != null ? `Tabela ${client.CODTAB}` : 'Sem tabela definida'} />
            {client.GRUPOICMS!=null&&<Info label="Grupo ICMS" value={client.GRUPOICMS}/>}
          </dl></div>
        </div>}
        {index === 1 && <div className="client-detail-sections">
          <div className="client-detail-card"><h3>Contato principal</h3><dl className="client-detail-grid"><Info label="Telefone" value={profile.TELEFONE} /><Info label="Celular" value={profile.CELULAR} /><Info label="E-mail" value={profile.EMAIL} /><Info label="E-mail para NF" value={profile.EMAILNFE} /></dl></div>
          {(details || !loading) && <div><h3>Outros contatos</h3>{details?.contacts.length ? <div className="client-detail-contacts">{details.contacts.map(contact => <article key={String(contact.CODCONTATO)}><h4>{contact.NOMECONTATO}</h4><dl className="client-detail-grid"><Info label="Cargo" value={contact.CARGO} /><Info label="Telefone" value={contact.TELEFONE} /><Info label="Celular" value={contact.CELULAR} /><Info label="E-mail" value={contact.EMAIL} /></dl></article>)}</div> : <p className="client-detail-empty">{details ? 'Nenhum outro contato cadastrado.' : 'Contatos adicionais indisponíveis.'}</p>}</div>}
        </div>}
        {index === 2 && <div className="client-detail-card"><dl className="client-detail-grid">
          <Info label="CEP" value={profile.CEP} /><Info label="Endereço" value={[profile.TIPOEND, profile.ENDERECO].filter(Boolean).join(' ')} /><Info label="Número" value={profile.NUMEND} />
          <Info label="Complemento" value={profile.COMPLEMENTO} /><Info label="Bairro" value={profile.BAIRRO} /><Info label="Cidade" value={profile.NOMECID} /><Info label="Estado" value={profile.UF} /><Info label="Município fiscal (IBGE)" value={profile.CODMUNFIS} />
        </dl></div>}
        {index === 3 && <>
          <div className="client-order-filters" role="group" aria-label="Filtrar pedidos por data">
            <label>Data de<select value={dateField} onChange={event => setDateField(event.target.value === 'DTFAT' ? 'DTFAT' : 'DTNEG')}><option value="DTNEG">Negociação</option><option value="DTFAT">Faturamento</option></select></label>
            <label>De<input type="date" value={dateFrom} max={dateTo || undefined} onChange={event => setDateFrom(event.target.value)} /></label>
            <label>Até<input type="date" value={dateTo} min={dateFrom || undefined} onChange={event => setDateTo(event.target.value)} /></label>
            {(dateFrom || dateTo) && <button type="button" className="secondary" onClick={() => { setDateFrom(''); setDateTo(''); }}>Limpar datas</button>}
          </div>
          {orderActionBusy && <p className="client-detail-status" role="status"><LoaderCircle size={16} className="spin" /> Consultando pedido…</p>}
          {orderActionError && <p className="global-error" role="alert">{orderActionError}</p>}
          {history.length > 0 && <div className="client-history-heading"><span>{history.length} {history.length === 1 ? 'pedido' : 'pedidos'}{!details ? ' · Última carga' : ''}</span></div>}
          {history.length ? <div className="client-detail-orders">{history.map(order => {
            const billed = isOrderBilled(order);
            return <article key={Number(order.NUNOTA)}>
              <div className="client-order-heading">
                <div><strong>Pedido {order.NUNOTA}</strong><small>{Number(order.CODTIPOPER) === 6 ? 'Bonificação' : 'Pedido de venda'}</small></div>
                <span className={`client-order-status ${billed ? 'billed' : ''}`}>{billed ? 'Faturado' : orderConferenceLabel(order)}</span>
                <strong className="client-order-value">{currency(Number(order.VLRNOTA || 0))}</strong>
                <button type="button" className="draft-menu-trigger" aria-label={`Mais opções do pedido ${order.NUNOTA}`} aria-expanded={actionOrder === Number(order.NUNOTA)} disabled={orderActionBusy} onClick={() => setActionOrder(current => current === Number(order.NUNOTA) ? null : Number(order.NUNOTA))}><MoreVertical size={19} /></button>
              </div>
              <dl className="client-detail-grid"><Info label="Negociação" value={clientDetailDate(order.DTNEG)} /><Info label="Faturamento" value={billed ? clientDetailDate(order.DTFAT) : 'Não faturado'} /></dl>
              {actionOrder === Number(order.NUNOTA) && <OrderActionsMenu title={`Opções do pedido ${order.NUNOTA}`} onClose={() => setActionOrder(null)}>
                <button type="button" disabled={!online || !canDownloadOrderNfe(order)} onClick={() => void openInvoice(Number(order.NUNOTA))}><FileText size={16} /> Abrir NF-e</button>
                <button type="button" disabled={!online || !onDuplicateOrder} onClick={() => void duplicate(Number(order.NUNOTA))}><Copy size={16} /> Duplicar pedido</button>
                {!online && <small>Conecte-se para usar estas opções.</small>}
              </OrderActionsMenu>}
            </article>;
          })}</div> : !loading && <p className="client-detail-empty">{dateFrom || dateTo ? 'Nenhum pedido no período selecionado.' : details ? 'Nenhum pedido encontrado.' : 'Nenhum pedido salvo neste aparelho.'}</p>}
        </>}
      </section>)}
    </div>
  </dialog>;
}
