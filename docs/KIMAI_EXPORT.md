# Kimai Export Feature

This plugin supports exporting your Obsidian timesheet entries to [Kimai](https://www.kimai.org/), an open-source time tracking application.

## Table of Contents

- [Overview](#overview)
- [Prerequisites](#prerequisites)
- [Setup](#setup)
- [Usage](#usage)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [API Details](#api-details)

## Overview

The Kimai export feature allows you to:

- Export timesheet entries from Obsidian to your Kimai instance
- Export by month, date range, or all entries
- Automatically map projects and activities
- Preserve hours, rates, and descriptions
- Test connection before exporting

## Prerequisites

Before using the Kimai export feature, you need:

1. **A Kimai Instance**: Either self-hosted or Kimai Cloud
   - URL format: `https://your-kimai-instance.com`
   - Must be accessible from your computer

2. **Kimai API Token**: 
   - Log into your Kimai instance
   - Go to your user profile (top-right menu)
   - Navigate to "API Access" or "API" section
   - Generate a new API token
   - Copy and save the token securely

3. **Project and Activity IDs**:
   - In Kimai, navigate to Projects or Activities
   - Note the ID numbers (visible in URLs or tables)
   - You'll need at least one default project ID and activity ID

## Setup

### 1. Enable Kimai Integration

1. Open Obsidian Settings
2. Navigate to the **Timesheet Report Plugin** settings
3. Scroll to the **Kimai Integration** section
4. Toggle **Enable Kimai Export** to ON

### 2. Configure Connection

Fill in the following fields:

#### Kimai Base URL
- Your Kimai instance URL
- Example: `https://kimai.example.com`
- Must include `http://` or `https://`
- Do NOT include trailing slash

#### API Token
- The API token you generated in Kimai
- Click the eye icon to reveal/hide the token
- Keep this secure and never share it

#### Default Project ID
- The numeric ID of your default Kimai project
- Example: `1`
- Used when no project is specified in timesheet entries
- To find: Go to Kimai → Projects → Check URL or ID column

#### Default Activity ID
- The numeric ID of your default Kimai activity
- Example: `1`
- Used when no activity is specified in timesheet entries
- To find: Go to Kimai → Activities → Check URL or ID column

#### Validate SSL Certificates
- Keep enabled (recommended) for production
- Only disable for self-signed certificates in development

### 3. Test Connection

1. Click the **Test Connection** button in settings
2. Wait for the test to complete
3. You should see a success message if configured correctly

## Usage

### Exporting Entries

1. **Open Command Palette**: `Ctrl/Cmd + P`
2. **Search**: Type "Export to Kimai"
3. **Select**: Choose "Export to Kimai" command
4. **Configure Export**:

#### Export by Month
- Select "Specific Month" from Export Type
- Choose the year and month
- Click Export

#### Export by Date Range
- Select "Date Range" from Export Type
- Enter start date (YYYY-MM-DD format)
- Enter end date (YYYY-MM-DD format)
- Click Export

#### Export All Entries
- Select "All Entries" from Export Type
- Click Export (use with caution!)

### What Gets Exported

Each timesheet entry is converted to a Kimai time entry with:

- **Date**: The date from your timesheet entry
- **Duration**: Hours converted to seconds
- **Project**: Mapped from entry or default project ID
- **Activity**: Mapped from task description or default activity ID
- **Description**: Combined from task description, notes, and source file
- **Rate**: Hourly rate if specified in entry
- **Tags**: Project name and other metadata

### Entry Mapping

The exporter attempts to match your Obsidian entries to Kimai projects and activities:

```
Obsidian Entry          →  Kimai Field
─────────────────────────────────────────
date                    →  begin (with default 09:00:00 time)
hours                   →  duration (converted to seconds)
project                 →  project (matched by name or default)
taskDescription         →  activity (matched by name or default)
notes + taskDescription →  description
rate                    →  hourlyRate
file reference          →  included in description
```

## Configuration

### Project Name Mapping

If your timesheet entry includes a `project` field, the exporter will:

1. Fetch all projects from Kimai
2. Try to find a case-insensitive match by name
3. Use the matched project ID
4. Fall back to default project ID if no match

### Activity Name Mapping

If your timesheet entry includes a `taskDescription`, the exporter will:

1. Fetch all activities from Kimai
2. Try to find a case-insensitive match by name
3. Use the matched activity ID
4. Fall back to default activity ID if no match

### Example Timesheet Entry

```yaml
---
date: 2024-01-15
hours: 8
project: Website Development
taskDescription: Frontend Implementation
notes: Implemented responsive navigation
rate: 75
---
```

This would export to Kimai as:
- Begin: `2024-01-15T09:00:00`
- Duration: `28800` seconds (8 hours)
- Project: Matched "Website Development" or default
- Activity: Matched "Frontend Implementation" or default
- Description: "Frontend Implementation | Implemented responsive navigation | [Source: 2024-01-15]"
- Hourly Rate: `75`

## Troubleshooting

### Connection Failed

**Error**: "Failed to connect to Kimai"

**Solutions**:
- Verify your Kimai URL is correct and accessible
- Check that your API token is valid
- Ensure HTTPS is used (or disable SSL validation for testing)
- Check firewall or network restrictions

### Authentication Failed

**Error**: "Kimai API error (401)"

**Solutions**:
- Regenerate your API token in Kimai
- Update the token in plugin settings
- Ensure the token hasn't expired

### Project/Activity Not Found

**Error**: "No project ID could be resolved"

**Solutions**:
- Configure default project ID in settings
- Verify the project ID exists in Kimai
- Check project visibility settings in Kimai

### Export Failed for Some Entries

**Partial Success**: "Export completed with errors: X successful, Y failed"

**Solutions**:
- Enable Debug Mode in plugin settings
- Check Obsidian console for detailed errors
- Verify problematic entries have valid dates
- Check Kimai for conflicting entries

### Invalid Date Format

**Error**: "Invalid date format"

**Solutions**:
- Ensure dates are in `YYYY-MM-DD` format
- Check that date fields are properly formatted in frontmatter
- Verify date range start < end

## API Details

### Authentication

The plugin uses Bearer token authentication:

```
Authorization: Bearer <your-api-token>
```

### Endpoints Used

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/projects` | GET | Fetch available projects |
| `/api/activities` | GET | Fetch available activities |
| `/api/timesheets` | POST | Create time entries |

### Request Format

Example timesheet creation request:

```json
{
  "begin": "2024-01-15T09:00:00",
  "duration": 28800,
  "project": 1,
  "activity": 2,
  "description": "Task description",
  "hourlyRate": 75,
  "billable": true,
  "tags": ["client-work"]
}
```

### Date Format

Kimai uses HTML5 "local date and time" format:
- Pattern: `YYYY-MM-DDTHH:mm:ss`
- Example: `2024-01-15T09:00:00`
- Timezone: Uses your Kimai user's configured timezone

### Rate Limits

- No official rate limits documented
- Plugin exports entries sequentially to avoid overwhelming the server
- For large exports (100+ entries), expect ~1-2 minutes

## Security Considerations

1. **API Token Storage**: 
   - Stored in Obsidian's plugin data directory
   - Not visible in UI (password field)
   - Never logged in debug mode

2. **SSL/TLS**:
   - Always use HTTPS in production
   - Validate SSL certificates (default: enabled)

3. **Permissions**:
   - API token requires "Timesheet: Create" permission
   - Verify permissions in Kimai user settings

## Advanced Usage

### Command-Line Export (Planned)

A standalone CLI script is available at `scripts/export-to-kimai.ts`, though currently requires integration with Obsidian vault access. Future versions may support standalone operation.

### Batch Export Strategy

For exporting large numbers of entries:

1. Export by month rather than all at once
2. Verify each month's export before continuing
3. Use Debug Mode to track progress
4. Keep backup of your timesheet data

### Custom Mapping Rules

Currently, project and activity mapping is automatic. For custom mapping:

1. Standardize project names in your timesheet entries
2. Match exact Kimai project/activity names
3. Or rely on default IDs for unmapped entries

## Further Reading

- [Kimai API Documentation](https://www.kimai.org/documentation/rest-api.html)
- [Kimai API Examples](https://www.kimai.org/documentation/rest-api-examples.html)
- [Kimai User API Access](https://www.kimai.org/documentation/2.13.0/user-api.html)

## Support

For issues with:
- **This plugin**: Create an issue in the plugin repository
- **Kimai API**: Consult [Kimai documentation](https://www.kimai.org/documentation/)
- **Connection issues**: Check your Kimai instance logs

## Changelog

### Version 1.0.0
- Initial Kimai export implementation
- Month, date range, and all-entries export
- Automatic project/activity mapping
- Connection testing
- SSL validation options
