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

export class ImplementationTool
  implements vscode.LanguageModelTool<IPositionInput>
{
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<IPositionInput>
  ) {
    const { filePath, line, character } = options.input;
    return {
      invocationMessage: `Finding implementations at ${filePath}:${line}:${character}`,
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<IPositionInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const { filePath, line, character } = options.input;
    const { uri, position } = await toUriAndPosition(filePath, line, character);

    const results = await executeWithRetry(() =>
      vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
        "vscode.executeImplementationProvider", uri, position
      )
    );

    if (!results?.length) {
      return textResult(
        `No implementations found at ${positionLabel(filePath, line, character)}. Ensure the position points to an interface, trait, or abstract class name.`
      );
    }

    const locations = resolveLocations(results);
    const formatted = await formatLocations(locations);
    return textResult(
      `Implementations found (${locations.length} result(s)):\n\n${formatted}`
    );
  }
}
