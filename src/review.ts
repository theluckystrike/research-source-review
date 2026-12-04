export interface Pin {
	id: string;
	sourcePath: string;
	blockId: string;
	dependentPath: string;
	approved: string;
	checkedAt: string;
	group: string;
}
export interface ReviewData { pins: Pin[]; groups: string[] }
export type Status = 'unchanged' | 'changed' | 'missing-block' | 'missing-source' | 'unsupported' | 'unreadable';
export interface Passage { status: 'found' | 'missing-block' | 'unsupported'; text: string | null; start: number; end: number }
export interface Comparison { pin: Pin; status: Status; current: string | null }
export const EMPTY_DATA: ReviewData = { pins: [], groups: [] };

/** Accept only a native link to an explicit block ID. The cache has already removed the alias. */
export function blockLink(link: string): { path: string; blockId: string } | null {
	if (typeof link !== 'string' || link.length === 0) return null;
	const clean = link.startsWith('\uFEFF') ? link.slice(1) : link;
	const match = /^(.*?)#\^([A-Za-z0-9-]+)$/.exec(clean);
	return match ? { path: match[1]!.replace(/\\/g, '/'), blockId: match[2]! } : null;
}

/** Read a small, explicit paragraph from fresh source text. No cached offsets are trusted on their own. */
export function paragraph(content: string, id: string): Passage {
	if (typeof id !== 'string' || !/^[A-Za-z0-9-]+$/.test(id)) return { status: 'unsupported', text: null, start: 0, end: 0 };
	if (typeof content !== 'string' || content.length === 0) return { status: 'missing-block', text: null, start: 0, end: 0 };
	const hasBom = content.startsWith('\uFEFF');
	const body = hasBom ? content.slice(1) : content;
	const lines = body.match(/[^\n]*\n|[^\n]+$/g) ?? [];
	let offset = hasBom ? 1 : 0;
	let start = 0;
	let buffer = '';
	let fence = '';
	let fenceLength = 0;
	let frontmatter = false;
	const found: Passage[] = [];
	const flush = () => {
		const raw = buffer.replace(/\r?\n$|\r$/, '');
		const marker = new RegExp(`(?:[ \\t]|\\r?\\n)\\^${id}[ \\t\\r]*$`);
		if (marker.test(raw)) {
			const text = raw.replace(marker, '');
			const unsupported = text.trim() === '' || text.split(/\r?\n/).some((line) => /^(?: {4}|\t| {0,3}(?:#{1,6}(?:\s|$)|>|[-+*]\s|\d+[.)]\s|`{3,}|~{3,}|<|\$\$|\[\^[^\]]+\]:))/.test(line) || /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line) || /^ {0,3}[-=]{2,}[ \t]*$/.test(line) || (line.includes('|') && line.includes('-') && /^[ \t:|-]+$/.test(line))) || /(?:^|\n) {0,3}(?:[-=]{2,}|\|.*\||[-:*| ]*\|[-:*| ]*)\s*$/.test(text);
			found.push({ status: unsupported ? 'unsupported' : 'found', text: unsupported ? null : text, start, end: start + raw.length });
		}
		buffer = '';
	};
	lines.forEach((line, index) => {
		const plain = line.replace(/\r?\n$|\r$/, '');
		if (index === 0 && plain === '---' && lines.slice(1).some((l) => /^(?:---|\.\.\.)\r?\n?$/.test(l))) { frontmatter = true; offset += line.length; return; }
		if (frontmatter) { if (plain === '---' || plain === '...') frontmatter = false; offset += line.length; return; }
		const boundary = /^ {0,3}(`{3,}|~{3,})/.exec(plain);
		if (fence) { if (boundary && boundary[1]![0] === fence && boundary[1]!.length >= fenceLength && /^ {0,3}(?:`+|~+)[ \t]*$/.test(plain)) fence = ''; offset += line.length; return; }
		if (boundary) { flush(); fence = boundary[1]![0]!; fenceLength = boundary[1]!.length; offset += line.length; return; }
		if (plain.trim() === '') flush();
		else { if (!buffer) start = offset; buffer += line; }
		offset += line.length;
	});
	flush();
	if (found.length > 1) return { status: 'unsupported', text: null, start: 0, end: 0 };
	return found[0] ?? { status: 'missing-block', text: null, start: 0, end: 0 };
}

export function compare(pin: Pin, passage: Passage | null): Comparison {
	return {
		pin: { ...pin },
		status: passage === null ? 'missing-source' : passage.status === 'found' ? (passage.text === pin.approved ? 'unchanged' : 'changed') : passage.status,
		current: passage?.text ?? null,
	};
}
export function canApprove(shown: Comparison, fresh: Comparison): boolean {
	if (!shown || !fresh || !shown.pin || !fresh.pin) return false;
	return fresh.current !== null && (fresh.status === 'changed' || fresh.status === 'unchanged') && shown.current === fresh.current && shown.pin.approved === fresh.pin.approved && shown.pin.sourcePath === fresh.pin.sourcePath && shown.pin.blockId === fresh.pin.blockId;
}
function normalizeVaultPath(value: string): string {
	return value.replace(/\\/g, '/').replace(/^\/+/, '');
}
export function renamedPath(path: string, oldPath: string, newPath: string): string {
	if (typeof path !== 'string') return '';
	const cleanPath = normalizeVaultPath(path);
	if (typeof oldPath !== 'string' || typeof newPath !== 'string') return cleanPath;
	const cleanOld = normalizeVaultPath(oldPath).replace(/\/+$/, '');
	const cleanNew = normalizeVaultPath(newPath).replace(/\/+$/, '');
	if (!cleanOld) return cleanPath;
	return cleanPath === cleanOld ? cleanNew : cleanPath.startsWith(cleanOld + '/') ? cleanNew + cleanPath.slice(cleanOld.length) : cleanPath;
}
export function normalizeData(value: unknown): ReviewData {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return { pins: [], groups: [] };
	const data = value as Partial<ReviewData>;
	const pins: Pin[] = [];
	if (Array.isArray(data.pins)) for (const pin of data.pins) {
		if (!pin || typeof pin !== 'object' || !['id', 'sourcePath', 'blockId', 'dependentPath', 'approved', 'checkedAt'].every((key) => typeof (pin as unknown as Record<string, unknown>)[key] === 'string')) continue;
		const sourcePath = normalizeVaultPath(pin.sourcePath);
		const dependentPath = normalizeVaultPath(pin.dependentPath);
		if (!pin.id || !sourcePath || !dependentPath || !/^[A-Za-z0-9-]+$/.test(pin.blockId) || pins.some((p) => p.id === pin.id || (p.sourcePath === sourcePath && p.blockId === pin.blockId && p.dependentPath === dependentPath))) continue;
		pins.push({ id: pin.id, sourcePath, blockId: pin.blockId, dependentPath, approved: pin.approved, checkedAt: pin.checkedAt, group: typeof pin.group === 'string' ? pin.group.trim() : '' });
	}
	const groups = Array.isArray(data.groups) ? [...new Set(data.groups.filter((g) => typeof g === 'string' && g.trim() !== '').map((g) => g.trim()))] : [];
	return { pins, groups };
}
function literal(text: string): string {
	const safe = typeof text === 'string' ? text : '';
	let length = 3;
	for (const match of safe.matchAll(/`+/g)) {
		if (match[0].length + 1 > length) length = match[0].length + 1;
	}
	const fence = '`'.repeat(length);
	return `${fence}\n${safe}\n${fence}`;
}
export function report(results: Comparison[], date: string, group: string): string {
	const list = Array.isArray(results) ? results : [];
	const safeDate = typeof date === 'string' ? date : '';
	const safeGroup = typeof group === 'string' ? group : '';
	return `# Research source review\n\nDate: ${safeDate}\n\nGroup: ${safeGroup || 'No group filter'}\n\n` + list.map((r) => `## ${r.status}\n\nSource: ${r.pin.sourcePath}#^${r.pin.blockId}\n\nDependent note: ${r.pin.dependentPath}\n\nLast checked: ${r.pin.checkedAt}\n\nApproved text\n\n${literal(r.pin.approved)}\n\nCurrent text\n\n${r.current === null ? 'No supported passage found.' : literal(r.current)}\n`).join('\n');
}

export interface Scenario { approved?: string; source?: string | null; blockId?: string; rename?: string; shown?: string; approve?: boolean; restart?: boolean }
/** Golden vectors use the same comparison and approval functions as the plugin. */
export function runScenario(s: Scenario): { status: Status; approved: string; sourcePath: string; current: string | null; accepted: boolean } {
	let pin: Pin = { id: 'pin-1', sourcePath: 'Source.md', blockId: s.blockId ?? 'limit', dependentPath: 'Conclusion.md', approved: s.approved ?? '30 days', checkedAt: '2026-10-14T00:00:00.000Z', group: '' };
	if (s.rename) pin.sourcePath = renamedPath(pin.sourcePath, 'Source.md', s.rename);
	const fresh = compare(pin, s.source === null ? null : paragraph(s.source ?? '30 days ^limit', pin.blockId));
	const shown = s.shown === undefined ? fresh : compare(pin, paragraph(s.shown, pin.blockId));
	const accepted = s.approve === true && canApprove(shown, fresh);
	if (accepted) pin.approved = fresh.current!;
	if (s.restart) pin = normalizeData(JSON.parse(JSON.stringify({ pins: [pin], groups: [] })) as unknown).pins[0]!;
	const final = compare(pin, s.source === null ? null : paragraph(s.source ?? '30 days ^limit', pin.blockId));
	return { status: final.status, approved: pin.approved, sourcePath: pin.sourcePath, current: final.current, accepted };
}
