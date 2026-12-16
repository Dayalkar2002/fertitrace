import { executeText } from '@/lib/db/spExecutor';
import { isDbConfigured } from '@/lib/db/pool';

export type { LeftMenuSubItem, LeftMenuItem, TopMenuItem } from '@/lib/nav-config';
import { DEFAULT_LEFT_MENUS, DEFAULT_TOP_MENUS, LeftMenuItem, TopMenuItem } from '@/lib/nav-config';
export { DEFAULT_LEFT_MENUS, DEFAULT_TOP_MENUS };

let menuTablesUnavailable = false;
let cachedLeftMenus: LeftMenuItem[] | null = null;
const cachedTopMenus = new Map<boolean, TopMenuItem[]>();

export async function getLeftMenuItems(): Promise<LeftMenuItem[]> {
  if (cachedLeftMenus) return cachedLeftMenus;
  if (isDbConfigured() && !menuTablesUnavailable) {
    try {
      const rows = await executeText<Record<string, unknown>>(`
        SELECT NodeId, NodeName, Label, Route, Icon, ParentNodeId, OrderIndex, IsActive, BadgeText
        FROM AppMenuLeft
        WHERE IsActive = 1
        ORDER BY OrderIndex ASC
      `);

      if (rows.recordset && rows.recordset.length > 0) {
        const all = rows.recordset;
        const parents = all.filter((r) => !r.ParentNodeId);
        const mapped = parents.map((p) => {
          const subs = all
            .filter((s) => Number(s.ParentNodeId) === Number(p.NodeId))
            .map((s) => ({
              nodeId: Number(s.NodeId),
              nodeName: String(s.NodeName),
              label: String(s.Label),
              route: String(s.Route),
              icon: s.Icon ? String(s.Icon) : undefined,
              orderIndex: Number(s.OrderIndex || 0),
              isActive: Boolean(s.IsActive),
            }));

          return {
            nodeId: Number(p.NodeId),
            nodeName: String(p.NodeName),
            label: String(p.Label),
            route: String(p.Route),
            icon: p.Icon ? String(p.Icon) : undefined,
            orderIndex: Number(p.OrderIndex || 0),
            isActive: Boolean(p.IsActive),
            badgeText: p.BadgeText ? String(p.BadgeText) : undefined,
            subModules: subs.length > 0 ? subs : undefined,
          };
        });
        const patched = mapped
          .filter((item) => item.nodeName !== 'cryopreservation' && item.nodeName !== 'embryo_management')
          .map((item) => {
            if (item.nodeName === 'oocyte_management') {
              return { ...item, label: 'Oocyte & Embryo', route: '/oocyte-embryo' };
            }
            if (item.nodeName === 'cycle_management') {
              return { ...item, label: 'Cycle Retrieval Screen', route: '/cycle/entry' };
            }
            if (item.nodeName === 'reports_analytics' || item.route === '/reports' || item.label.toLowerCase().includes('report')) {
              return { ...item, label: 'Report' };
            }
            if (item.nodeName !== 'communication' || (item.subModules && item.subModules.length > 0)) {
              return item;
            }
            const fallback = DEFAULT_LEFT_MENUS.find((row) => row.nodeName === 'communication');
            return fallback?.subModules ? { ...item, subModules: fallback.subModules } : item;
          });
        cachedLeftMenus = orderWorkflowMenus(ensureMediaMenu(ensureIuiMenu(ensureCycleCreationMenu(patched))));
        return cachedLeftMenus;
      }
    } catch {
      menuTablesUnavailable = true;
    }
  }
  cachedLeftMenus = orderWorkflowMenus(ensureMediaMenu(DEFAULT_LEFT_MENUS));
  return cachedLeftMenus;
}

function ensureMediaMenu(items: LeftMenuItem[]): LeftMenuItem[] {
  if (items.some((item) => item.nodeName === 'media' || item.route === '/media')) {
    return items.map((item) => (item.nodeName === 'media' ? { ...item, icon: 'media', label: 'Media' } : item));
  }
  const mediaItem = DEFAULT_LEFT_MENUS.find((item) => item.nodeName === 'media');
  if (!mediaItem) return items;
  const oocyteIndex = items.findIndex(
    (item) => item.nodeName === 'oocyte_management' || item.route === '/oocyte-embryo'
  );
  if (oocyteIndex < 0) return [...items, mediaItem];
  return [...items.slice(0, oocyteIndex + 1), mediaItem, ...items.slice(oocyteIndex + 1)];
}

function ensureIuiMenu(items: LeftMenuItem[]): LeftMenuItem[] {
  if (items.some((item) => item.nodeName === 'iui_module' || item.route === '/iui')) {
    return items;
  }
  const iuiItem = DEFAULT_LEFT_MENUS.find((item) => item.nodeName === 'iui_module');
  if (!iuiItem) return items;
  const retrievalIndex = items.findIndex(
    (item) => item.nodeName === 'cycle_management' || item.route === '/cycle/entry'
  );
  if (retrievalIndex < 0) return [...items, iuiItem];
  return [...items.slice(0, retrievalIndex + 1), iuiItem, ...items.slice(retrievalIndex + 1)];
}

function ensureCycleCreationMenu(items: LeftMenuItem[]): LeftMenuItem[] {
  if (items.some((item) => item.nodeName === 'cycle_creation' || item.route === '/cycle/creation')) {
    return items;
  }
  const creation = DEFAULT_LEFT_MENUS.find((item) => item.nodeName === 'cycle_creation');
  if (!creation) return items;
  const retrievalIndex = items.findIndex(
    (item) => item.nodeName === 'cycle_management' || item.route === '/cycle/entry'
  );
  if (retrievalIndex < 0) return [creation, ...items];
  return [...items.slice(0, retrievalIndex), creation, ...items.slice(retrievalIndex)];
}

function orderWorkflowMenus(items: LeftMenuItem[]): LeftMenuItem[] {
  const getDefault = (nodeName: string) => DEFAULT_LEFT_MENUS.find((d) => d.nodeName === nodeName);

  const byKey = new Map<string, LeftMenuItem>();
  for (const item of items) {
    byKey.set(item.route, item);
  }

  const etItem = byKey.get('/et') || getDefault('et_module');
  const btItem = byKey.get('/bt') || getDefault('bt_module');
  const consentItem = byKey.get('/consent') || getDefault('consent_forms');
  const reportItem = byKey.get('/reports') || getDefault('reports_analytics');
  const commItem = byKey.get('/communication') || getDefault('communication');

  const managedRoutes = new Set(['/et', '/bt', '/consent', '/reports', '/communication']);
  const rest = items.filter((item) => !managedRoutes.has(item.route));
  const oocyteIdx = rest.findIndex(
    (item) => item.nodeName === 'oocyte_management' || item.route === '/oocyte-embryo'
  );
  const tailSequence = [etItem, btItem, consentItem, reportItem, commItem].filter(
    (x): x is LeftMenuItem => Boolean(x)
  );
  if (oocyteIdx < 0) return [...rest, ...tailSequence];
  return [...rest.slice(0, oocyteIdx + 1), ...tailSequence, ...rest.slice(oocyteIdx + 1)];
}

export async function getTopMenuItems(onlyActive = true): Promise<TopMenuItem[]> {
  const cached = cachedTopMenus.get(onlyActive);
  if (cached) return cached;
  if (isDbConfigured() && !menuTablesUnavailable) {
    try {
      const sqlQuery = onlyActive
        ? `SELECT TopMenuId, NodeName, Label, Route, Icon, OrderIndex, IsActive, RequiresBarcode FROM AppMenuTop WHERE IsActive = 1 ORDER BY OrderIndex ASC`
        : `SELECT TopMenuId, NodeName, Label, Route, Icon, OrderIndex, IsActive, RequiresBarcode FROM AppMenuTop ORDER BY OrderIndex ASC`;

      const rows = await executeText<Record<string, unknown>>(sqlQuery);

      if (rows.recordset && rows.recordset.length > 0) {
        const res = rows.recordset.map((r) => {
          const nodeName = String(r.NodeName);
          return {
            topMenuId: Number(r.TopMenuId),
            nodeName,
            label: String(r.Label),
            route: nodeName === 'cycle_barcode' ? '/cycle/creation' : String(r.Route),
            icon: r.Icon ? String(r.Icon) : undefined,
            orderIndex: Number(r.OrderIndex || 0),
            isActive: Boolean(r.IsActive),
            requiresBarcode: Boolean(r.RequiresBarcode),
          };
        });
        cachedTopMenus.set(onlyActive, res);
        return res;
      }
    } catch {
      menuTablesUnavailable = true;
    }
  }

  const fallback = onlyActive ? DEFAULT_TOP_MENUS.filter((m) => m.isActive) : DEFAULT_TOP_MENUS;
  cachedTopMenus.set(onlyActive, fallback);
  return fallback;
}
