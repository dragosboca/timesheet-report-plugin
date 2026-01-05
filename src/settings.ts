import { App, PluginSettingTab, Setting } from 'obsidian';
import TimesheetReportPlugin from './main';

export interface TimesheetReportSettings {
  timesheetFolder: string;
  currencySymbol: string;
  hoursPerWorkday: number;      // Hours per working day
  refreshInterval: number;
  debugMode: boolean;
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'; // Date format preference
  reportTemplateFolder: string; // Folder containing report templates
  reportOutputFolder: string;   // Where to save generated reports
  defaultReportTemplate: string; // Default template for report generation
  useStyleSettings: boolean;    // Whether to use Style Settings for colors
  chartColors: {
    primary: string;
    secondary: string;
    tertiary: string;
    quaternary: string;
    background: string;
  };
  project: {
    name: string;
    type: 'hourly' | 'fixed-hours' | 'retainer';
    budgetHours?: number;        // Only for fixed-hours/retainer projects
    startDate?: string;          // Optional project start date
    deadline?: string;           // Optional project deadline
    defaultRate?: number;        // Default hourly rate for this project
  };
  kimai?: {
    enabled: boolean;            // Enable Kimai integration
    baseUrl: string;             // Kimai instance URL
    apiToken: string;            // API authentication token
    defaultProjectId?: number;   // Default Kimai project ID
    defaultActivityId?: number;  // Default Kimai activity ID
    validateSSL: boolean;        // Validate SSL certificates
  };
}

export const DEFAULT_SETTINGS: TimesheetReportSettings = {
  timesheetFolder: 'Timesheets',
  currencySymbol: '€',
  hoursPerWorkday: 8,        // Default 8 hours per workday
  refreshInterval: 60,       // in minutes
  debugMode: false,
  dateFormat: 'DD/MM/YYYY',  // Default to DD/MM/YYYY format
  reportTemplateFolder: 'Templates',
  reportOutputFolder: 'Reports/Timesheet',
  defaultReportTemplate: '',
  useStyleSettings: true,    // Default to using Style Settings if available
  chartColors: {
    primary: '#3b82f6',      // Modern blue
    secondary: '#ef4444',    // Modern red
    tertiary: '#10b981',     // Modern green
    quaternary: '#8b5cf6',   // Modern purple
    background: 'rgba(0, 0, 0, 0.05)',
  },
  project: {
    name: "Untitled Project",
    type: "hourly",
  },
  kimai: {
    enabled: false,
    baseUrl: '',
    apiToken: '',
    validateSSL: true,
  }
};

export class TimesheetReportSettingTab extends PluginSettingTab {
  plugin: TimesheetReportPlugin;

  constructor(app: App, plugin: TimesheetReportPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  private isStyleSettingsAvailable(): boolean {
    return !!(this.app as any).plugins?.plugins?.['obsidian-style-settings'];
  }

  private async getAvailableFolders(): Promise<string[]> {
    const folders: string[] = [];

    const collectFolders = (folder: any, path: string = '') => {
      if (folder && 'children' in folder) {
        const children = (folder as any).children;
        for (const child of children) {
          if ('children' in child) {
            const childPath = path ? `${path}/${child.name}` : child.name;
            folders.push(childPath);
            collectFolders(child, childPath);
          }
        }
      }
    };

    try {
      const rootFolder = this.app.vault.getRoot();
      collectFolders(rootFolder);
    } catch (error) {
      console.warn('Could not load folders:', error);
    }

    return folders.sort();
  }

  private async getAvailableTemplates(): Promise<string[]> {
    const templateFolder = this.plugin.settings.reportTemplateFolder || 'Templates';
    const templates: string[] = [];

    try {
      const folder = this.app.vault.getAbstractFileByPath(templateFolder);
      if (folder && 'children' in folder) {
        const children = (folder as any).children;
        for (const child of children) {
          if (child.path.endsWith('.md')) {
            templates.push(child.path);
          }
        }
      }
    } catch (error) {
      console.warn('Could not load templates:', error);
    }

    return templates;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    // Render settings asynchronously
    this.renderSettings(containerEl);
  }

  private async renderSettings(containerEl: HTMLElement): Promise<void> {

    // Timesheet folder path
    new Setting(containerEl)
      .setName('Timesheet Folder')
      .setDesc('The folder where your timesheet files are stored')
      .addText(text => text
        .setPlaceholder('Timesheets')
        .setValue(this.plugin.settings.timesheetFolder)
        .onChange(async (value) => {
          this.plugin.settings.timesheetFolder = value;
          await this.plugin.saveSettings();
        }));

    // Currency symbol
    new Setting(containerEl)
      .setName('Currency Symbol')
      .setDesc('Symbol to use for monetary values')
      .addText(text => text
        .setPlaceholder('€')
        .setValue(this.plugin.settings.currencySymbol)
        .onChange(async (value) => {
          this.plugin.settings.currencySymbol = value;
          await this.plugin.saveSettings();
        }));

    // Date format
    new Setting(containerEl)
      .setName('Date Format')
      .setDesc('Format for displaying dates in reports and tables')
      .addDropdown(dropdown => dropdown
        .addOption('DD/MM/YYYY', 'DD/MM/YYYY (31/12/2025)')
        .addOption('MM/DD/YYYY', 'MM/DD/YYYY (12/31/2025)')
        .addOption('YYYY-MM-DD', 'YYYY-MM-DD (2025-12-31)')
        .setValue(this.plugin.settings.dateFormat)
        .onChange(async (value) => {
          this.plugin.settings.dateFormat = value as 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
          await this.plugin.saveSettings();
        }));

    // Hours per workday
    new Setting(containerEl)
      .setName('Hours Per Workday')
      .setDesc('Number of working hours per day (used for utilization calculation)')
      .addText(text => text
        .setPlaceholder('8')
        .setValue(String(this.plugin.settings.hoursPerWorkday))
        .onChange(async (value) => {
          const numValue = parseFloat(value);
          if (!isNaN(numValue) && numValue > 0) {
            this.plugin.settings.hoursPerWorkday = numValue;
            await this.plugin.saveSettings();
          }
        }));

    // Auto-refresh interval
    new Setting(containerEl)
      .setName('Auto-refresh Interval (minutes)')
      .setDesc('How often to automatically refresh the report (0 to disable)')
      .addText(text => text
        .setPlaceholder('60')
        .setValue(String(this.plugin.settings.refreshInterval))
        .onChange(async (value) => {
          const numValue = parseFloat(value);
          if (!isNaN(numValue) && numValue >= 0) {
            this.plugin.settings.refreshInterval = numValue;
            await this.plugin.saveSettings();
          }
        }));

    // Debug mode
    new Setting(containerEl)
      .setName('Debug Mode')
      .setDesc('Enable debug logging for troubleshooting')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.debugMode)
        .onChange(async (value) => {
          this.plugin.settings.debugMode = value;
          await this.plugin.saveSettings();
        }));

    // Project Configuration section
    new Setting(containerEl).setName('Project Configuration').setHeading();

    // Project name
    new Setting(containerEl)
      .setName('Project Name')
      .setDesc('Name of the current project (displayed in reports)')
      .addText(text => text
        .setPlaceholder('My Awesome Project')
        .setValue(this.plugin.settings.project.name)
        .onChange(async (value) => {
          this.plugin.settings.project.name = value;
          await this.plugin.saveSettings();
        }));

    // Project type
    new Setting(containerEl)
      .setName('Project Type')
      .setDesc('Type of billing/tracking for this project')
      .addDropdown(dropdown => dropdown
        .addOption('hourly', 'Hourly/Time & Materials')
        .addOption('fixed-hours', 'Fixed Hour Budget')
        .addOption('retainer', 'Retainer/Block Hours')
        .setValue(this.plugin.settings.project.type)
        .onChange(async (value) => {
          this.plugin.settings.project.type = value as 'hourly' | 'fixed-hours' | 'retainer';
          await this.plugin.saveSettings();
          this.display(); // Refresh to show/hide budget fields
        }));

    // Budget hours (only show for fixed-hours/retainer)
    if (this.plugin.settings.project.type === 'fixed-hours' || this.plugin.settings.project.type === 'retainer') {
      new Setting(containerEl)
        .setName('Budget Hours')
        .setDesc('Total hours allocated/purchased for this project')
        .addText(text => text
          .setPlaceholder('120')
          .setValue(String(this.plugin.settings.project.budgetHours || ''))
          .onChange(async (value) => {
            const numValue = parseFloat(value);
            if (!isNaN(numValue) && numValue > 0) {
              this.plugin.settings.project.budgetHours = numValue;
              await this.plugin.saveSettings();
            }
          }));

      // Project deadline (optional for fixed-hours/retainer)
      new Setting(containerEl)
        .setName('Project Deadline (Optional)')
        .setDesc('Target completion date for this project')
        .addText(text => text
          .setPlaceholder('2024-03-30')
          .setValue(this.plugin.settings.project.deadline || '')
          .onChange(async (value) => {
            this.plugin.settings.project.deadline = value || undefined;
            await this.plugin.saveSettings();
          }));
    }

    // Default rate (optional for all project types)
    new Setting(containerEl)
      .setName('Default Hourly Rate (Optional)')
      .setDesc('Default rate for timesheet entries (can be overridden per entry)')
      .addText(text => text
        .setPlaceholder('75')
        .setValue(String(this.plugin.settings.project.defaultRate || ''))
        .onChange(async (value) => {
          const numValue = parseFloat(value);
          if (!isNaN(numValue) && numValue >= 0) {
            this.plugin.settings.project.defaultRate = numValue;
            await this.plugin.saveSettings();
          }
        }));

    // Report Generation section
    new Setting(containerEl).setName('Report Generation').setHeading();

    // Report template folder
    const folders = await this.getAvailableFolders();
    new Setting(containerEl)
      .setName('Report Template Folder')
      .setDesc('The folder where your report templates are stored')
      .addDropdown(dropdown => {
        dropdown.addOption('Templates', 'Templates (default)');

        folders.forEach(folder => {
          if (folder !== 'Templates') {
            dropdown.addOption(folder, folder);
          }
        });

        dropdown.setValue(this.plugin.settings.reportTemplateFolder || 'Templates');

        dropdown.onChange(async (value) => {
          this.plugin.settings.reportTemplateFolder = value;
          await this.plugin.saveSettings();
          containerEl.empty();
          await this.renderSettings(containerEl); // Refresh to update template list
        });
      });

    // Report output folder
    new Setting(containerEl)
      .setName('Report Output Folder')
      .setDesc('The folder where generated reports will be saved')
      .addText(text => text
        .setPlaceholder('Reports/Timesheet')
        .setValue(this.plugin.settings.reportOutputFolder)
        .onChange(async (value) => {
          this.plugin.settings.reportOutputFolder = value;
          await this.plugin.saveSettings();
        }));

    // Default report template
    const templates = await this.getAvailableTemplates();
    new Setting(containerEl)
      .setName('Default Report Template')
      .setDesc('Default template to use for report generation')
      .addDropdown(dropdown => {
        dropdown.addOption('', 'Built-in Template');

        templates.forEach(template => {
          dropdown.addOption(template, template);
        });

        dropdown.setValue(this.plugin.settings.defaultReportTemplate || '');

        dropdown.onChange(async (value) => {
          this.plugin.settings.defaultReportTemplate = value;
          await this.plugin.saveSettings();
        });
      });

    // Color settings section
    new Setting(containerEl).setName('Appearance').setHeading();

    // Style Settings integration
    if (this.isStyleSettingsAvailable()) {
      new Setting(containerEl)
        .setName('Use Style Settings for Colors')
        .setDesc('Use the Style Settings plugin for chart color customization. When enabled, chart colors will automatically match your theme.')
        .addToggle(toggle => toggle
          .setValue(this.plugin.settings.useStyleSettings)
          .onChange(async (value) => {
            this.plugin.settings.useStyleSettings = value;
            await this.plugin.saveSettings();
            this.display(); // Refresh to show/hide manual color settings
          }));

      if (this.plugin.settings.useStyleSettings) {
        new Setting(containerEl)
          .setName('Theme Integration Active')
          .setDesc('Chart colors are managed by Style Settings. Open Style Settings to customize the "Timesheet Report" section.')
          .setClass('setting-item-description');
        // Skip manual color settings but continue to show other sections
      } else {
        // Manual color settings (only shown if Style Settings is disabled)
        new Setting(containerEl).setName('Manual Color Settings').setHeading();

        // Primary color
        new Setting(containerEl)
          .setName('Primary Color')
          .setDesc('Main chart color (for hours data)')
          .addText(text => text
            .setPlaceholder('#3b82f6')
            .setValue(this.plugin.settings.chartColors.primary)
            .onChange(async (value) => {
              this.plugin.settings.chartColors.primary = value;
              await this.plugin.saveSettings();
            }));

        // Secondary color
        new Setting(containerEl)
          .setName('Secondary Color')
          .setDesc('Secondary chart color (for utilization)')
          .addText(text => text
            .setPlaceholder('#ef4444')
            .setValue(this.plugin.settings.chartColors.secondary)
            .onChange(async (value) => {
              this.plugin.settings.chartColors.secondary = value;
              await this.plugin.saveSettings();
            }));

        // Tertiary color
        new Setting(containerEl)
          .setName('Success Color')
          .setDesc('Color for revenue and positive metrics')
          .addText(text => text
            .setPlaceholder('#10b981')
            .setValue(this.plugin.settings.chartColors.tertiary)
            .onChange(async (value) => {
              this.plugin.settings.chartColors.tertiary = value;
              await this.plugin.saveSettings();
            }));

        // Quaternary color
        new Setting(containerEl)
          .setName('Accent Color')
          .setDesc('Color for budget and additional data')
          .addText(text => text
            .setPlaceholder('#8b5cf6')
            .setValue(this.plugin.settings.chartColors.quaternary)
            .onChange(async (value) => {
              this.plugin.settings.chartColors.quaternary = value;
              await this.plugin.saveSettings();
            }));

        // Background color
        new Setting(containerEl)
          .setName('Background Color')
          .setDesc('Chart background color')
          .addText(text => text
            .setPlaceholder('rgba(0, 0, 0, 0.05)')
            .setValue(this.plugin.settings.chartColors.background)
            .onChange(async (value) => {
              this.plugin.settings.chartColors.background = value;
              await this.plugin.saveSettings();
            }));
      }
    } else {
      new Setting(containerEl)
        .setName('Style Settings Not Available')
        .setDesc('Install the Style Settings plugin for enhanced theme integration and color customization.')
        .setClass('setting-item-description');

      // Manual color settings (only shown if Style Settings is not available)
      new Setting(containerEl).setName('Manual Color Settings').setHeading();

      // Primary color
      new Setting(containerEl)
        .setName('Primary Color')
        .setDesc('Main chart color (for hours data)')
        .addText(text => text
          .setPlaceholder('#3b82f6')
          .setValue(this.plugin.settings.chartColors.primary)
          .onChange(async (value) => {
            this.plugin.settings.chartColors.primary = value;
            await this.plugin.saveSettings();
          }));

      // Secondary color
      new Setting(containerEl)
        .setName('Secondary Color')
        .setDesc('Secondary chart color (for utilization)')
        .addText(text => text
          .setPlaceholder('#ef4444')
          .setValue(this.plugin.settings.chartColors.secondary)
          .onChange(async (value) => {
            this.plugin.settings.chartColors.secondary = value;
            await this.plugin.saveSettings();
          }));

      // Tertiary color
      new Setting(containerEl)
        .setName('Success Color')
        .setDesc('Color for revenue and positive metrics')
        .addText(text => text
          .setPlaceholder('#10b981')
          .setValue(this.plugin.settings.chartColors.tertiary)
          .onChange(async (value) => {
            this.plugin.settings.chartColors.tertiary = value;
            await this.plugin.saveSettings();
          }));

      // Quaternary color
      new Setting(containerEl)
        .setName('Accent Color')
        .setDesc('Color for budget and additional data')
        .addText(text => text
          .setPlaceholder('#8b5cf6')
          .setValue(this.plugin.settings.chartColors.quaternary)
          .onChange(async (value) => {
            this.plugin.settings.chartColors.quaternary = value;
            await this.plugin.saveSettings();
          }));

      // Background color
      new Setting(containerEl)
        .setName('Background Color')
        .setDesc('Chart background color')
        .addText(text => text
          .setPlaceholder('rgba(0, 0, 0, 0.05)')
          .setValue(this.plugin.settings.chartColors.background)
          .onChange(async (value) => {
            this.plugin.settings.chartColors.background = value;
            await this.plugin.saveSettings();
          }));
    }

    // Kimai Integration section
    new Setting(containerEl).setName('Kimai Integration').setHeading();

    new Setting(containerEl)
      .setName('Enable Kimai Export')
      .setDesc('Enable integration with Kimai time tracking system')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.kimai?.enabled || false)
        .onChange(async (value) => {
          if (!this.plugin.settings.kimai) {
            this.plugin.settings.kimai = {
              enabled: value,
              baseUrl: '',
              apiToken: '',
              validateSSL: true,
            };
          } else {
            this.plugin.settings.kimai.enabled = value;
          }
          await this.plugin.saveSettings();
          this.display(); // Refresh to show/hide Kimai settings
        }));

    if (this.plugin.settings.kimai?.enabled) {
      new Setting(containerEl)
        .setName('Kimai Base URL')
        .setDesc('The URL of your Kimai instance (e.g., https://kimai.example.com)')
        .addText(text => text
          .setPlaceholder('https://kimai.example.com')
          .setValue(this.plugin.settings.kimai?.baseUrl || '')
          .onChange(async (value) => {
            if (this.plugin.settings.kimai) {
              this.plugin.settings.kimai.baseUrl = value;
              await this.plugin.saveSettings();
            }
          }));

      new Setting(containerEl)
        .setName('API Token')
        .setDesc('Your Kimai API token (generated in your user profile)')
        .addText(text => {
          text.inputEl.type = 'password';
          text
            .setPlaceholder('Enter your API token')
            .setValue(this.plugin.settings.kimai?.apiToken || '')
            .onChange(async (value) => {
              if (this.plugin.settings.kimai) {
                this.plugin.settings.kimai.apiToken = value;
                await this.plugin.saveSettings();
              }
            });
        });

      new Setting(containerEl)
        .setName('Default Project ID')
        .setDesc('Default Kimai project ID to use when no project is specified')
        .addText(text => text
          .setPlaceholder('1')
          .setValue(String(this.plugin.settings.kimai?.defaultProjectId || ''))
          .onChange(async (value) => {
            const numValue = parseInt(value);
            if (!isNaN(numValue) && numValue > 0 && this.plugin.settings.kimai) {
              this.plugin.settings.kimai.defaultProjectId = numValue;
              await this.plugin.saveSettings();
            }
          }));

      new Setting(containerEl)
        .setName('Default Activity ID')
        .setDesc('Default Kimai activity ID to use when no activity is specified')
        .addText(text => text
          .setPlaceholder('1')
          .setValue(String(this.plugin.settings.kimai?.defaultActivityId || ''))
          .onChange(async (value) => {
            const numValue = parseInt(value);
            if (!isNaN(numValue) && numValue > 0 && this.plugin.settings.kimai) {
              this.plugin.settings.kimai.defaultActivityId = numValue;
              await this.plugin.saveSettings();
            }
          }));

      new Setting(containerEl)
        .setName('Validate SSL Certificates')
        .setDesc('Disable this only if using self-signed certificates (not recommended)')
        .addToggle(toggle => toggle
          .setValue(this.plugin.settings.kimai?.validateSSL ?? true)
          .onChange(async (value) => {
            if (this.plugin.settings.kimai) {
              this.plugin.settings.kimai.validateSSL = value;
              await this.plugin.saveSettings();
            }
          }));

      new Setting(containerEl)
        .setName('Test Connection')
        .setDesc('Test the connection to your Kimai instance')
        .addButton(button => button
          .setButtonText('Test Connection')
          .setCta()
          .onClick(async () => {
            button.setDisabled(true);
            button.setButtonText('Testing...');

            try {
              const { KimaiExporter } = await import('./export/KimaiExporter');
              const exporter = new KimaiExporter(this.plugin, {
                baseUrl: this.plugin.settings.kimai?.baseUrl || '',
                apiToken: this.plugin.settings.kimai?.apiToken || '',
                defaultProjectId: this.plugin.settings.kimai?.defaultProjectId,
                defaultActivityId: this.plugin.settings.kimai?.defaultActivityId,
                validateSSL: this.plugin.settings.kimai?.validateSSL ?? true,
              });

              await exporter.testConnection();
            } catch (error) {
              console.error('Kimai connection test failed:', error);
            } finally {
              button.setDisabled(false);
              button.setButtonText('Test Connection');
            }
          }));

      new Setting(containerEl)
        .setDesc('To find your project and activity IDs, log into Kimai and navigate to the Projects or Activities sections. The ID is shown in the URL or table.')
        .setClass('setting-item-description');
    }
  }
}
