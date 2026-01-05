import { App, Modal, Notice, Setting } from 'obsidian';
import TimesheetReportPlugin from '../main';
import { KimaiExporter } from '../export/KimaiExporter';
import { VaultTimesheetDataSource } from '../datasource/vault-datasource';

/**
 * Modal for exporting timesheet entries to Kimai
 */
export class KimaiExportModal extends Modal {
  private plugin: TimesheetReportPlugin;
  private exportType: 'month' | 'dateRange' | 'all' = 'month';
  private year: number;
  private month: number;
  private startDate: string;
  private endDate: string;

  constructor(app: App, plugin: TimesheetReportPlugin) {
    super(app);
    this.plugin = plugin;

    // Set defaults
    const now = new Date();
    this.year = now.getFullYear();
    this.month = now.getMonth() + 1;
    this.startDate = this.formatDate(new Date(now.getFullYear(), now.getMonth(), 1));
    this.endDate = this.formatDate(now);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('kimai-export-modal');

    contentEl.createEl('h2', { text: 'Export to Kimai' });

    // Check if Kimai is enabled
    if (!this.plugin.settings.kimai?.enabled) {
      contentEl.createEl('p', {
        text: '⚠️ Kimai integration is not enabled. Please enable it in the plugin settings first.',
        cls: 'mod-warning',
      });

      new Setting(contentEl)
        .addButton(button => button
          .setButtonText('Close')
          .onClick(() => this.close()));
      return;
    }

    // Check if configuration is complete
    const hasConfig = this.plugin.settings.kimai?.baseUrl &&
      this.plugin.settings.kimai?.apiToken &&
      this.plugin.settings.kimai?.defaultProjectId &&
      this.plugin.settings.kimai?.defaultActivityId;

    if (!hasConfig) {
      contentEl.createEl('p', {
        text: '⚠️ Kimai configuration is incomplete. Please configure your Kimai URL, API token, project ID, and activity ID in the plugin settings.',
        cls: 'mod-warning',
      });

      new Setting(contentEl)
        .addButton(button => button
          .setButtonText('Close')
          .onClick(() => this.close()));
      return;
    }

    // Export type selection
    new Setting(contentEl)
      .setName('Export Type')
      .setDesc('Select the time period to export')
      .addDropdown(dropdown => dropdown
        .addOption('month', 'Specific Month')
        .addOption('dateRange', 'Date Range')
        .addOption('all', 'All Entries')
        .setValue(this.exportType)
        .onChange(value => {
          this.exportType = value as 'month' | 'dateRange' | 'all';
          this.onOpen(); // Refresh modal
        }));

    // Month-specific options
    if (this.exportType === 'month') {
      new Setting(contentEl)
        .setName('Year')
        .setDesc('Select the year to export')
        .addText(text => text
          .setValue(String(this.year))
          .onChange(value => {
            const numValue = parseInt(value);
            if (!isNaN(numValue)) {
              this.year = numValue;
            }
          }));

      new Setting(contentEl)
        .setName('Month')
        .setDesc('Select the month to export')
        .addDropdown(dropdown => {
          dropdown
            .addOption('1', 'January')
            .addOption('2', 'February')
            .addOption('3', 'March')
            .addOption('4', 'April')
            .addOption('5', 'May')
            .addOption('6', 'June')
            .addOption('7', 'July')
            .addOption('8', 'August')
            .addOption('9', 'September')
            .addOption('10', 'October')
            .addOption('11', 'November')
            .addOption('12', 'December')
            .setValue(String(this.month))
            .onChange(value => {
              this.month = parseInt(value);
            });
        });
    }

    // Date range options
    if (this.exportType === 'dateRange') {
      new Setting(contentEl)
        .setName('Start Date')
        .setDesc('Start date (YYYY-MM-DD)')
        .addText(text => text
          .setPlaceholder('2024-01-01')
          .setValue(this.startDate)
          .onChange(value => {
            this.startDate = value;
          }));

      new Setting(contentEl)
        .setName('End Date')
        .setDesc('End date (YYYY-MM-DD)')
        .addText(text => text
          .setPlaceholder('2024-01-31')
          .setValue(this.endDate)
          .onChange(value => {
            this.endDate = value;
          }));
    }

    // Info message
    const infoEl = contentEl.createDiv({ cls: 'kimai-export-info' });
    infoEl.createEl('p', {
      text: 'ℹ️ This will export timesheet entries to your Kimai instance. Entries will be created as new time records.',
    });

    // Action buttons
    const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });

    new Setting(buttonContainer)
      .addButton(button => button
        .setButtonText('Cancel')
        .onClick(() => this.close()))
      .addButton(button => button
        .setButtonText('Export')
        .setCta()
        .onClick(() => this.performExport()));
  }

  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private async performExport() {
    try {
      // Create data source
      const dataSource = new VaultTimesheetDataSource(this.plugin);

      // Fetch entries based on export type
      let entries;
      if (this.exportType === 'month') {
        entries = await dataSource.query({
          year: this.year,
          month: this.month,
        });
        new Notice(`Found ${entries.length} entries for ${this.year}-${String(this.month).padStart(2, '0')}`);
      } else if (this.exportType === 'dateRange') {
        const start = new Date(this.startDate);
        const end = new Date(this.endDate);

        if (isNaN(start.getTime()) || isNaN(end.getTime())) {
          new Notice('Invalid date format. Please use YYYY-MM-DD format.');
          return;
        }

        if (start > end) {
          new Notice('Start date must be before end date.');
          return;
        }

        entries = await dataSource.query({
          dateRange: { start, end },
        });
        new Notice(`Found ${entries.length} entries between ${this.startDate} and ${this.endDate}`);
      } else {
        // Export all entries
        entries = await dataSource.query({});
        new Notice(`Found ${entries.length} total entries`);
      }

      if (entries.length === 0) {
        new Notice('No entries found for the selected period.');
        this.close();
        return;
      }

      // Create exporter
      const exporter = new KimaiExporter(this.plugin, {
        baseUrl: this.plugin.settings.kimai!.baseUrl,
        apiToken: this.plugin.settings.kimai!.apiToken,
        defaultProjectId: this.plugin.settings.kimai!.defaultProjectId,
        defaultActivityId: this.plugin.settings.kimai!.defaultActivityId,
        validateSSL: this.plugin.settings.kimai!.validateSSL,
      });

      // Validate configuration
      const validation = exporter.validateConfig();
      if (!validation.valid) {
        new Notice(`Configuration error: ${validation.errors.join(', ')}`);
        return;
      }

      // Close modal before starting export
      this.close();

      // Perform export
      new Notice('Starting export to Kimai...');
      const summary = await exporter.exportEntries(entries);

      // Show results
      if (summary.failed > 0) {
        new Notice(`Export completed with errors: ${summary.successful} successful, ${summary.failed} failed`, 10000);

        // Log failed entries
        summary.results
          .filter(r => !r.success)
          .forEach(r => {
            this.plugin.debugLogger?.log(`Failed to export entry: ${r.entry.date} - ${r.error}`);
          });
      } else {
        new Notice(`✅ Successfully exported ${summary.successful} entries to Kimai!`, 5000);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      new Notice(`Export failed: ${errorMessage}`);
      this.plugin.debugLogger?.log(`Kimai export error: ${errorMessage}`);
    }
  }
}
