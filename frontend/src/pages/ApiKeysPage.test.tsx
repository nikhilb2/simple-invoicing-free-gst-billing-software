import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { describe, expect, it } from 'vitest';
import ApiKeysPage from './ApiKeysPage';

const pageSource = readFileSync(resolve(__dirname, 'ApiKeysPage.tsx'), 'utf8');
const stylesSource = readFileSync(resolve(__dirname, '../styles.css'), 'utf8');

describe('ApiKeysPage wording', () => {
  it('points AI assistant users to Connected Apps in the hero copy', () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/settings/api-keys">
        <ApiKeysPage />
      </StaticRouter>,
    );

    expect(html).toContain(
      'Keys for your own scripts and tools that use the REST API. To connect Claude, ChatGPT or another AI assistant, use ',
    );
    expect(html).toContain('<a href="/settings/connected-apps">Connected Apps</a> instead.');
    expect(html.toLowerCase()).not.toContain('mcp');
  });

  it('uses REST API wording for empty state and placeholder with no MCP mentions', () => {
    expect(pageSource).toContain(
      'No API keys yet. Create one when a script or tool needs to use the REST API.',
    );
    expect(pageSource).toContain('placeholder="e.g. Stock sync script"');
    expect(pageSource.toLowerCase()).not.toContain('mcp');
  });

  it('styles inline links in .section-copy with underline, accent colour, and tap padding', () => {
    const ruleMatch = stylesSource.match(
      /\.section-copy a:not\(\.button\):not\(\.link-button\) \{[^}]*\}/,
    );
    expect(ruleMatch).not.toBeNull();
    const rule = ruleMatch![0];
    expect(rule).toContain('--accent');
    expect(rule).toContain('text-decoration: underline;');
    expect(rule).toContain('padding-block: 4px;');
  });
});
