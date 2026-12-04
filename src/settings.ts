import { PluginSettingTab, type SettingDefinitionItem, type Setting } from 'obsidian';
import { sponsorsSettingItems, proNoticeKind, renderProValueCard } from './license/github-obsidian';
import { PRO_UI } from './pro';
import type ResearchSourceReviewPlugin from './main';
import { helloSettingItems } from './hello/settings';

export class ResearchSourceReviewSettingTab extends PluginSettingTab {
	constructor(app: ConstructorParameters<typeof PluginSettingTab>[0], private reviewPlugin: ResearchSourceReviewPlugin) { super(app, reviewPlugin); }
	getSettingDefinitions(): SettingDefinitionItem[] {
		// The product rows, then the "More from NoteMods" card (packages/hello).
		return [...this.productSettingDefinitions(), ...helloSettingItems()];
	}

	productSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: 'Pro catalog value',
				visible: () => !this.reviewPlugin.pro || proNoticeKind(this.reviewPlugin.pro) === 'pitch',
				render: (setting: Setting) => {
					setting.settingEl.empty();
					renderProValueCard(setting.settingEl, {
						pluginId: 'research-source-review',
						surface: 'settings',
						detail: PRO_UI.proSummary,
						proFeatures: [
							'Create named review groups to organize pins by research project',
							'Filter scans to a single project group without mixing unrelated sources',
							'Save dated local Markdown review reports with approved and current text',
						],
					});
				},
			},
			...(this.reviewPlugin.pro ? sponsorsSettingItems(this.reviewPlugin.pro, PRO_UI) : []),
			{ name: 'Local review data', desc: 'Pins contain source text and note paths. Scans run when you select Scan saved pins. Reports are new Markdown notes in the vault root.' },
		];
	}
}
