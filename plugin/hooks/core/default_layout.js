export const DEFAULT_LAYOUT = {
    spec: 'agent-pane-layout/0.2',
    layout_id: 'default',
    layout_version: '1.2.0',
    labels: {
        token_meter: 'TOKENS',
        file_ledger: 'FILES',
        findings: 'FINDINGS',
        counters: 'ACTIVITY',
        report: 'REPORT'
    },
    surface: 'theme',
    voice: true,
    tiers: [
        {
            id: 'row',
            min: {
                cols: 24,
                rows: 1
            },
            regions: [
                {
                    region: 'header',
                    mode: 'inline',
                    sprite: 'glyph'
                },
                {
                    region: 'token_meter',
                    mode: 'inline'
                },
                {
                    region: 'findings',
                    mode: 'inline'
                }
            ]
        },
        {
            id: 'tile',
            min: {
                cols: 26,
                rows: 5
            },
            regions: [
                {
                    region: 'header',
                    mode: 'line',
                    sprite: 'glyph'
                },
                {
                    region: 'token_meter',
                    mode: 'line'
                },
                {
                    region: 'findings',
                    mode: 'inline'
                },
                {
                    region: 'counters',
                    mode: 'line'
                },
                {
                    region: 'recorder',
                    mode: 'inline'
                }
            ]
        },
        {
            id: 'card',
            min: {
                cols: 36,
                rows: 13
            },
            regions: [
                {
                    region: 'header',
                    sprite: 'small'
                },
                {
                    region: 'token_meter',
                    mode: 'line'
                },
                {
                    region: 'findings',
                    mode: 'line'
                },
                {
                    region: 'counters',
                    mode: 'line'
                },
                {
                    region: 'recorder',
                    mode: 'line'
                }
            ]
        },
        {
            id: 'standard',
            min: {
                cols: 38,
                rows: 26
            },
            voice: true,
            regions: [
                {
                    region: 'header',
                    sprite: 'small'
                },
                {
                    region: 'token_meter'
                },
                {
                    region: 'findings',
                    limit: 4
                },
                {
                    region: 'file_ledger',
                    limit: 5
                },
                {
                    region: 'counters'
                },
                {
                    region: 'recorder',
                    mode: 'line'
                }
            ]
        },
        {
            id: 'focus',
            min: {
                cols: 56,
                rows: 41
            },
            voice: true,
            regions: [
                {
                    region: 'header',
                    sprite: 'small'
                },
                {
                    region: 'recorder'
                },
                {
                    region: 'token_meter'
                },
                {
                    region: 'findings',
                    limit: 8
                },
                {
                    region: 'file_ledger',
                    limit: 12
                },
                {
                    region: 'counters'
                },
                {
                    region: 'report'
                }
            ]
        }
    ]
};
