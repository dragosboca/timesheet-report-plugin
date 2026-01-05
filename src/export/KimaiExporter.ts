import { Notice } from 'obsidian';
import TimesheetReportPlugin from '../main';
import { TimeEntry } from '../datasource/types';
import { DateUtils } from '../utils/date-utils';

/**
 * Configuration for Kimai API connection
 */
export interface KimaiConfig {
  baseUrl: string;
  apiToken: string;
  defaultProjectId?: number;
  defaultActivityId?: number;
  validateSSL?: boolean;
}

/**
 * Kimai timesheet entry format
 * Based on Kimai API documentation
 */
interface KimaiTimeEntry {
  begin: string;           // ISO 8601 format: YYYY-MM-DDTHH:mm:ss
  end?: string;            // ISO 8601 format (optional if duration is provided)
  duration?: number;       // Duration in seconds (alternative to end)
  project: number;         // Project ID (required)
  activity: number;        // Activity ID (required)
  description?: string;    // Entry description
  billable?: boolean;      // Whether entry is billable
  fixedRate?: number;      // Fixed rate for this entry
  hourlyRate?: number;     // Hourly rate for this entry
  tags?: string;           // Tags as comma-separated string (not array!)
  exported?: boolean;      // Whether entry is exported
  user?: number;           // User ID (usually set by API automatically)
}

/**
 * Response from Kimai API when creating a timesheet entry
 */
interface KimaiTimeEntryResponse {
  id: number;
  begin: string;
  end: string;
  duration: number;
  description: string;
  project: number;
  activity: number;
  user: number;
  tags: string[];
  billable: boolean;
  exported: boolean;
  rate: number;
}

/**
 * Kimai project structure
 */
interface KimaiProject {
  id: number;
  name: string;
  customer: number;
  visible: boolean;
}

/**
 * Kimai activity structure
 */
interface KimaiActivity {
  id: number;
  name: string;
  project?: number;
  visible: boolean;
}

/**
 * Export result for a single entry
 */
interface ExportResult {
  success: boolean;
  entry: TimeEntry;
  kimaiId?: number;
  error?: string;
}

/**
 * Overall export summary
 */
interface ExportSummary {
  total: number;
  successful: number;
  failed: number;
  results: ExportResult[];
}

/**
 * Exporter for sending timesheet entries to Kimai time tracking system
 */
export class KimaiExporter {
  private plugin: TimesheetReportPlugin;
  private config: KimaiConfig;

  constructor(plugin: TimesheetReportPlugin, config: KimaiConfig) {
    this.plugin = plugin;
    this.config = config;
  }

  /**
   * Export multiple timesheet entries to Kimai
   */
  async exportEntries(entries: TimeEntry[]): Promise<ExportSummary> {
    const results: ExportResult[] = [];
    let successful = 0;
    let failed = 0;

    new Notice(`Starting export of ${entries.length} entries to Kimai...`);

    for (const entry of entries) {
      try {
        const kimaiEntry = await this.convertToKimaiFormat(entry);
        const response = await this.createKimaiEntry(kimaiEntry);

        results.push({
          success: true,
          entry,
          kimaiId: response.id,
        });
        successful++;

        this.plugin.debugLogger?.log(`Successfully exported entry for ${entry.date}: ${response.id}`);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        results.push({
          success: false,
          entry,
          error: errorMessage,
        });
        failed++;

        this.plugin.debugLogger?.log(`Failed to export entry for ${entry.date}: ${errorMessage}`);
      }
    }

    new Notice(`Export complete: ${successful} successful, ${failed} failed`);

    return {
      total: entries.length,
      successful,
      failed,
      results,
    };
  }

  /**
   * Convert a TimeEntry to Kimai format
   */
  private async convertToKimaiFormat(entry: TimeEntry): Promise<KimaiTimeEntry> {
    // entry.date is a UTC date, use UTC methods to get correct date components
    const year = entry.date.getUTCFullYear();
    const month = String(entry.date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(entry.date.getUTCDate()).padStart(2, '0');
    const dateStr = `${year}-${month}-${day}`;

    const beginTime = `${dateStr}T09:00:00`; // Default start time (9 AM)

    this.plugin.debugLogger?.log(`Converting entry: ${dateStr}, hours: ${entry.hours}`);

    // Calculate end time based on hours (using local time)
    const endHour = 9 + Math.floor(entry.hours);
    const endMinute = Math.round((entry.hours % 1) * 60);
    const endTime = `${dateStr}T${String(endHour).padStart(2, '0')}:${String(endMinute).padStart(2, '0')}:00`;

    this.plugin.debugLogger?.log(`Time range: ${beginTime} to ${endTime}`);

    // Get project and activity IDs
    const projectId = await this.resolveProjectId(entry.project);
    const activityId = await this.resolveActivityId(entry.taskDescription);

    this.plugin.debugLogger?.log(`Resolved IDs - Project: ${projectId}, Activity: ${activityId}`);

    // Build Kimai entry with begin and end times (not duration)
    const kimaiEntry: KimaiTimeEntry = {
      begin: beginTime,
      end: endTime,
      project: projectId,
      activity: activityId,
    };

    // Skip description - leave empty in Kimai
    // const description = this.buildDescription(entry);
    // if (description) {
    //   kimaiEntry.description = description;
    // }

    // Add billable flag explicitly
    kimaiEntry.billable = true;

    // Only add rate if available and user has permission
    // Note: This field may not be available for all users
    if (entry.rate && entry.rate > 0) {
      kimaiEntry.hourlyRate = entry.rate;
    }

    // Skip tags for now - they need better extraction logic
    // TODO: Implement proper tag extraction from entry metadata
    // const tags = this.extractTags(entry);
    // if (tags.length > 0) {
    //   kimaiEntry.tags = tags.join(',');
    // }

    this.plugin.debugLogger?.log(`Kimai entry prepared:`, JSON.stringify(kimaiEntry));

    return kimaiEntry;
  }

  /**
   * Build description from entry data
   */
  private buildDescription(entry: TimeEntry): string {
    const parts: string[] = [];

    if (entry.taskDescription) {
      parts.push(entry.taskDescription);
    }

    if (entry.notes) {
      parts.push(entry.notes);
    }

    // Add source file reference if available
    if (entry.file) {
      parts.push(`[Source: ${entry.file.basename}]`);
    }

    return parts.join(' | ') || 'Time entry';
  }

  /**
   * Extract tags from entry
   */
  private extractTags(entry: TimeEntry): string[] {
    const tags: string[] = [];

    // Add project as tag if available
    if (entry.project) {
      tags.push(entry.project);
    }

    // Could add more tag extraction logic here based on notes/description

    return tags;
  }

  /**
   * Resolve project ID from project name or use default
   */
  private async resolveProjectId(projectName?: string): Promise<number> {
    // If project name is provided, try to find it
    if (projectName) {
      try {
        const projects = await this.fetchProjects();
        const matchingProject = projects.find(
          (p) => p.name.toLowerCase() === projectName.toLowerCase()
        );

        if (matchingProject) {
          return matchingProject.id;
        }

        this.plugin.debugLogger?.log(`Project "${projectName}" not found in Kimai, using default`);
      } catch (error) {
        this.plugin.debugLogger?.log(`Error fetching projects: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // Use default project ID from config
    if (this.config.defaultProjectId) {
      return this.config.defaultProjectId;
    }

    throw new Error('No project ID could be resolved. Please configure a default project ID.');
  }

  /**
   * Resolve activity ID from task description or use default
   */
  private async resolveActivityId(taskDescription?: string): Promise<number> {
    // If task description is provided, try to find matching activity
    if (taskDescription) {
      try {
        const activities = await this.fetchActivities();
        const matchingActivity = activities.find(
          (a) => a.name.toLowerCase() === taskDescription.toLowerCase()
        );

        if (matchingActivity) {
          return matchingActivity.id;
        }

        this.plugin.debugLogger?.log(`Activity "${taskDescription}" not found in Kimai, using default`);
      } catch (error) {
        this.plugin.debugLogger?.log(`Error fetching activities: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // Use default activity ID from config
    if (this.config.defaultActivityId) {
      return this.config.defaultActivityId;
    }

    throw new Error('No activity ID could be resolved. Please configure a default activity ID.');
  }

  /**
   * Fetch all projects from Kimai
   */
  private async fetchProjects(): Promise<KimaiProject[]> {
    const response = await this.makeRequest<KimaiProject[]>('/api/projects', 'GET');
    return response;
  }

  /**
   * Fetch all activities from Kimai
   */
  private async fetchActivities(): Promise<KimaiActivity[]> {
    const response = await this.makeRequest<KimaiActivity[]>('/api/activities', 'GET');
    return response;
  }

  /**
   * Create a timesheet entry in Kimai
   */
  private async createKimaiEntry(entry: KimaiTimeEntry): Promise<KimaiTimeEntryResponse> {
    const response = await this.makeRequest<KimaiTimeEntryResponse>(
      '/api/timesheets',
      'POST',
      entry
    );
    return response;
  }

  /**
   * Make an HTTP request to Kimai API
   */
  private async makeRequest<T>(
    endpoint: string,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    body?: unknown
  ): Promise<T> {
    const url = `${this.config.baseUrl}${endpoint}`;

    const headers: Record<string, string> = {
      'Authorization': `Bearer ${this.config.apiToken}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    const options: RequestInit = {
      method,
      headers,
    };

    if (body && (method === 'POST' || method === 'PATCH')) {
      options.body = JSON.stringify(body);
      this.plugin.debugLogger?.log(`Request body for ${method} ${endpoint}:`, JSON.stringify(body, null, 2));
    }

    try {
      this.plugin.debugLogger?.log(`Making ${method} request to: ${url}`);
      const response = await fetch(url, options);

      this.plugin.debugLogger?.log(`Response status: ${response.status} ${response.statusText}`);

      if (!response.ok) {
        const errorText = await response.text();
        this.plugin.debugLogger?.log(`Error response body:`, errorText);
        throw new Error(`Kimai API error (${response.status}): ${errorText}`);
      }

      const data = await response.json() as T;
      this.plugin.debugLogger?.log(`Response data:`, JSON.stringify(data, null, 2));
      return data;
    } catch (error) {
      this.plugin.debugLogger?.log(`Request failed with error:`, error);
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Request failed: ${String(error)}`);
    }
  }

  /**
   * Test connection to Kimai API
   */
  async testConnection(): Promise<boolean> {
    try {
      // Try to fetch projects as a connection test
      await this.fetchProjects();
      new Notice('Successfully connected to Kimai!');
      return true;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      new Notice(`Failed to connect to Kimai: ${errorMessage}`);
      return false;
    }
  }

  /**
   * Validate configuration
   */
  validateConfig(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!this.config.baseUrl) {
      errors.push('Kimai base URL is required');
    } else if (!this.config.baseUrl.startsWith('http://') && !this.config.baseUrl.startsWith('https://')) {
      errors.push('Kimai base URL must start with http:// or https://');
    }

    if (!this.config.apiToken) {
      errors.push('Kimai API token is required');
    }

    if (!this.config.defaultProjectId) {
      errors.push('Default project ID is required');
    }

    if (!this.config.defaultActivityId) {
      errors.push('Default activity ID is required');
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Create a minimal test entry to diagnose API issues
   */
  async createMinimalTestEntry(): Promise<KimaiTimeEntryResponse> {
    const now = new Date();
    const dateStr = DateUtils.formatDateISO(now);

    // Absolute minimum required fields only
    const minimalEntry: KimaiTimeEntry = {
      begin: `${dateStr}T09:00:00`,
      project: this.config.defaultProjectId!,
      activity: this.config.defaultActivityId!,
    };

    this.plugin.debugLogger?.log('Creating minimal test entry:', JSON.stringify(minimalEntry, null, 2));

    return await this.createKimaiEntry(minimalEntry);
  }
}
