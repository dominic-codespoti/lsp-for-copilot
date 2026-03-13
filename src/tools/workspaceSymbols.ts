import * as vscode from "vscode";
import type { IQueryInput } from "../types.js";
import { symbolKindName, textResult } from "../utils/lsp.js";

export class WorkspaceSymbolsTool
  implements vscode.LanguageModelTool<IQueryInput>
{
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<IQueryInput>
  ) {
    return {
      invocationMessage: `Searching workspace for symbol "${options.input.query}"`,
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<IQueryInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const results = await vscode.commands.executeCommand<
      vscode.SymbolInformation[]
    >("vscode.executeWorkspaceSymbolProvider", options.input.query);

    if (!results?.length) {
      return textResult(
        `No symbols matching "${options.input.query}" found in the workspace.`
      );
    }

    const maxResults = 30;
    const capped = results.slice(0, maxResults);

    const lines = capped.map((si) => {
      const loc = si.location;
      const line = loc.range.start.line + 1;
      return `${symbolKindName(si.kind)} ${si.name}${si.containerName ? ` (in ${si.containerName})` : ""} — ${loc.uri.fsPath}:${line}`;
    });

    let output = `Workspace symbols matching "${options.input.query}" (${results.length} result(s)):\n\n${lines.join("\n")}`;
    if (results.length > maxResults) {
      output += `\n\n... and ${results.length - maxResults} more results (truncated)`;
    }

    return textResult(output);
  }
}
