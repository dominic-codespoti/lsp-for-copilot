import * as vscode from "vscode";
import type { IPositionInput } from "../types.js";
import {
  resolveLocations,
  formatLocations,
  toUriAndPosition,
  positionLabel,
  executeWithRetry,
  textResult,
} from "../utils/lsp.js";

export class FindReferencesTool
  implements vscode.LanguageModelTool<IPositionInput>
{
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<IPositionInput>
  ) {
    const { filePath, line, character } = options.input;
    return {
      invocationMessage: `Finding references at ${filePath}:${line}:${character}`,
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<IPositionInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const { filePath, line, character } = options.input;
    const { uri, position } = await toUriAndPosition(filePath, line, character);

    const results = await executeWithRetry(() =>
      vscode.commands.executeCommand<vscode.Location[]>(
        "vscode.executeReferenceProvider", uri, position
      )
    );

    if (!results?.length) {
      return textResult(
        `No references found at ${positionLabel(filePath, line, character)}. Ensure the position points to a symbol name.`
      );
    }

    const locations = resolveLocations(results);
    const formatted = await formatLocations(locations);
    return textResult(`References found (${locations.length} result(s)):\n\n${formatted}`);
  }
}
