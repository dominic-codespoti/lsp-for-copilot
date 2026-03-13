import * as vscode from "vscode";
import type { IDocumentInput } from "../types.js";
import { textResult } from "../utils/lsp.js";

const MAX_DIAGNOSTICS = 100;

function severityName(severity: vscode.DiagnosticSeverity): string {
  switch (severity) {
    case vscode.DiagnosticSeverity.Error: return "Error";
    case vscode.DiagnosticSeverity.Warning: return "Warning";
    case vscode.DiagnosticSeverity.Information: return "Info";
    case vscode.DiagnosticSeverity.Hint: return "Hint";
    default: return "Unknown";
  }
}

export class DiagnosticsTool
  implements vscode.LanguageModelTool<IDocumentInput>
{
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<IDocumentInput>
  ) {
    return {
      invocationMessage: `Getting diagnostics for ${options.input.filePath}`,
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<IDocumentInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const uri = vscode.Uri.file(options.input.filePath);
    // Ensure the document is open so the language server has it loaded
    await vscode.workspace.openTextDocument(uri);

    const diagnostics = vscode.languages.getDiagnostics(uri);

    if (!diagnostics.length) {
      return textResult(`No diagnostics (errors, warnings, or hints) found in ${options.input.filePath}.`);
    }

    // Sort by severity (errors first), then by line
    const sorted = [...diagnostics].sort((a, b) => {
      if (a.severity !== b.severity) return a.severity - b.severity;
      return a.range.start.line - b.range.start.line;
    });

    const capped = sorted.slice(0, MAX_DIAGNOSTICS);
    const lines: string[] = [];

    for (const diag of capped) {
      const line = diag.range.start.line + 1; // 1-based display
      const char = diag.range.start.character + 1;
      const severity = severityName(diag.severity);
      const source = diag.source ? ` [${diag.source}]` : "";
      const code = diag.code
        ? typeof diag.code === "object"
          ? ` (${diag.code.value})`
          : ` (${diag.code})`
        : "";
      lines.push(`${severity}${source}${code} at line ${line}:${char}: ${diag.message}`);
    }

    const errorCount = sorted.filter(d => d.severity === vscode.DiagnosticSeverity.Error).length;
    const warnCount = sorted.filter(d => d.severity === vscode.DiagnosticSeverity.Warning).length;
    const infoCount = sorted.length - errorCount - warnCount;

    let summary = `Diagnostics for ${options.input.filePath}: ${sorted.length} total`;
    summary += ` (${errorCount} error(s), ${warnCount} warning(s), ${infoCount} info/hint(s))`;

    let output = `${summary}\n\n${lines.join("\n")}`;
    if (sorted.length > MAX_DIAGNOSTICS) {
      output += `\n\n... and ${sorted.length - MAX_DIAGNOSTICS} more diagnostics (truncated).`;
    }

    return textResult(output);
  }
}
