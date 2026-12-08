import type { Mock } from "vitest";
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { of } from 'rxjs';
import { WidgetHistoryGraphDialogComponent } from './widget-history-graph-dialog.component';
import { AppService } from '../../services/app-service';
import { HistoryApiClientService, IHistoryValuesResponse } from '../../services/history-api-client.service';
import { HistoryToGraphMapperService } from '../../services/history-to-graph-mapper.service';
import { UnitsService } from '../../services/units.service';
import { IWidget } from '../../interfaces/widgets-interface';
import { ISkipSeriesDefinition } from '../../contracts/skip-series-contract';
import { GraphStatsDomain } from '../../utils/graph-stats.util';

describe('WidgetHistoryGraphDialogComponent', () => {
  let fixture: ComponentFixture<WidgetHistoryGraphDialogComponent>;
  let component: WidgetHistoryGraphDialogComponent;
  let historyApiClientMock: {
    getPaths: Mock;
    getValues: Mock;
  };
  let historyMapperMock: {
    mapValuesToChartDatapoints: Mock;
  };
  let convertToUnitMock: Mock;
  let resolvePathMeasureMock: Mock;
  let getUnitDisplaySymbolMock: Mock;

  const theme = {
    green: '#11aa44',
    orange: '#dd7700',
    pink: '#cc4488',
    purple: '#7755cc',
    yellow: '#d0aa00',
    grey: '#7a7a7a',
    blue: '#2266dd',
    contrast: '#ffffff',
    contrastDim: '#c0c0c0',
    contrastDimmer: '#5a5a5a'
  };

  const seriesDefinitions: ISkipSeriesDefinition[] = [
    {
      seriesId: 'widget-bms-1:bms:battery-1:capacity.stateOfCharge:default',
      seriesUuid: 'widget-bms-1:bms:battery-1:capacity.stateOfCharge:default',
      ownerWidgetUuid: 'widget-bms-1',
      ownerWidgetSelector: 'widget-bms',
      path: 'self.electrical.batteries.battery-1.capacity.stateOfCharge',
      enabled: true
    },
    {
      seriesId: 'widget-bms-1:bms:battery-1:current:default',
      seriesUuid: 'widget-bms-1:bms:battery-1:current:default',
      ownerWidgetUuid: 'widget-bms-1',
      ownerWidgetSelector: 'widget-bms',
      path: 'self.electrical.batteries.battery-1.current',
      enabled: true
    }
  ];

  const widget: IWidget = {
    uuid: 'widget-bms-1',
    type: 'widget-bms',
    config: {
      displayName: 'Battery History',
      color: 'blue'
    }
  } as IWidget;

  beforeEach(async () => {
    historyApiClientMock = {
      getPaths: vi.fn().mockResolvedValue([]),
      getValues: vi.fn().mockImplementation(({ paths }: {
        paths: string;
      }) => Promise.resolve({
        data: [{}],
        requestedPath: paths
      }))
    };

    historyMapperMock = {
      mapValuesToChartDatapoints: vi.fn().mockImplementation((response: {
        requestedPath?: string;
      }) => {
        if (response.requestedPath?.includes('stateOfCharge')) {
          return [{ timestamp: 1000, data: { value: 0.62 } }];
        }

        return [{ timestamp: 1000, data: { value: 14.5 } }];
      })
    };

    convertToUnitMock = vi.fn().mockImplementation((_unit: string, value: number) => value);
    resolvePathMeasureMock = vi.fn().mockReturnValue('unitless');
    getUnitDisplaySymbolMock = vi.fn().mockImplementation((measure: string | null | undefined) => measure ?? '');

    await TestBed.configureTestingModule({
      imports: [WidgetHistoryGraphDialogComponent],
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            title: 'Battery History',
            widget,
            seriesDefinitions
          }
        },
        {
          provide: AppService,
          useValue: {
            cssThemeColorRoles$: of(theme)
          }
        },
        { provide: HistoryApiClientService, useValue: historyApiClientMock },
        { provide: HistoryToGraphMapperService, useValue: historyMapperMock },
        {
          provide: UnitsService,
          useValue: {
            convertToUnit: convertToUnitMock,
            resolvePathMeasure: resolvePathMeasureMock,
            getUnitDisplaySymbol: getUnitDisplaySymbolMock
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetHistoryGraphDialogComponent);
    component = fixture.componentInstance;
  });

  it('uses axis-metric colors for BMS series and keeps first-entity lines solid', async () => {
    const socDataset = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        borderColor: string;
        yAxisID: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(seriesDefinitions[0], 0);
    const currentDataset = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        borderColor: string;
        yAxisID: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(seriesDefinitions[1], 1);

    expect(socDataset).not.toBeNull();
    expect(currentDataset).not.toBeNull();
    expect(socDataset?.data[0].y).toBe(62);
    expect(socDataset?.yAxisID).toBe('ySoc');
    expect(currentDataset?.yAxisID).toBe('yCurrent');
    expect(socDataset?.borderDash).toBeUndefined();
    expect(currentDataset?.borderDash).toBeUndefined();
    expect(socDataset?.borderColor).toBe(theme.blue);
    expect(currentDataset?.borderColor).toBe(theme.green);
  });

  it('uses series-order dash with metric-order colors across multiple BMS entities', async () => {
    const bmsSeries: ISkipSeriesDefinition[] = [
      {
        seriesId: 'widget-bms-1:bms:battery-1:capacity.stateOfCharge:default',
        seriesUuid: 'widget-bms-1:bms:battery-1:capacity.stateOfCharge:default',
        ownerWidgetUuid: 'widget-bms-1',
        ownerWidgetSelector: 'widget-bms',
        path: 'self.electrical.batteries.battery-1.capacity.stateOfCharge',
        enabled: true
      },
      {
        seriesId: 'widget-bms-1:bms:battery-1:current:default',
        seriesUuid: 'widget-bms-1:bms:battery-1:current:default',
        ownerWidgetUuid: 'widget-bms-1',
        ownerWidgetSelector: 'widget-bms',
        path: 'self.electrical.batteries.battery-1.current',
        enabled: true
      },
      {
        seriesId: 'widget-bms-1:bms:battery-2:capacity.stateOfCharge:default',
        seriesUuid: 'widget-bms-1:bms:battery-2:capacity.stateOfCharge:default',
        ownerWidgetUuid: 'widget-bms-1',
        ownerWidgetSelector: 'widget-bms',
        path: 'self.electrical.batteries.battery-2.capacity.stateOfCharge',
        enabled: true
      },
      {
        seriesId: 'widget-bms-1:bms:battery-2:current:default',
        seriesUuid: 'widget-bms-1:bms:battery-2:current:default',
        ownerWidgetUuid: 'widget-bms-1',
        ownerWidgetSelector: 'widget-bms',
        path: 'self.electrical.batteries.battery-2.current',
        enabled: true
      }
    ];

    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Battery History',
      widget,
      seriesDefinitions: bmsSeries
    };

    const soc1 = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        borderColor: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(bmsSeries[0], 0);

    const current1 = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        borderColor: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(bmsSeries[1], 1);

    const soc2 = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        borderColor: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(bmsSeries[2], 2);

    const current2 = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        borderColor: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(bmsSeries[3], 3);

    expect(soc1?.borderColor).toBe(theme.blue);
    expect(soc2?.borderColor).toBe(theme.blue);
    expect(current1?.borderColor).toBe(theme.green);
    expect(current2?.borderColor).toBe(theme.green);

    expect(soc1?.borderDash).toBeUndefined();
    expect(current1?.borderDash).toBeUndefined();
    expect(soc2?.borderDash).toEqual([6, 4]);
    expect(current2?.borderDash).toEqual([6, 4]);
  });

  it('builds dual y-axes for BMS graphs and colors axis titles by metric', () => {
    (component as unknown as {
      pendingDatasets: {
        yAxisID?: string;
      }[];
    }).pendingDatasets = [{ yAxisID: 'ySoc' }];

    const scales = (component as unknown as {
      buildYScales: (unitLabel: string) => Record<string, unknown>;
    }).buildYScales('');

    expect(scales['ySoc']).toBeDefined();
    expect(scales['yCurrent']).toBeDefined();
    expect(scales['y']).toBeUndefined();
    expect((scales['ySoc'] as {
      title?: {
        color?: string;
      };
    }).title?.color).toBe(theme.blue);
    expect((scales['yCurrent'] as {
      title?: {
        color?: string;
      };
    }).title?.color).toBe(theme.green);
  });

  it('classifies solar panelPower/current on dual axes, converts power W to kW, and keeps first-entity lines solid', async () => {
    historyApiClientMock.getValues.mockImplementation(({ paths }: {
      paths: string;
    }) => Promise.resolve({
      data: [{}],
      requestedPath: paths
    }));

    historyMapperMock.mapValuesToChartDatapoints.mockImplementation((response: {
      requestedPath?: string;
    }) => {
      if (response.requestedPath?.includes('panelPower')) {
        return [{ timestamp: 1000, data: { value: 8200 } }];
      }

      return [{ timestamp: 1000, data: { value: 12.5 } }];
    });

    const panelPowerSeries: ISkipSeriesDefinition = {
      seriesId: 'widget-solar-1:solar:charger-1:panelPower:default',
      seriesUuid: 'widget-solar-1:solar:charger-1:panelPower:default',
      ownerWidgetUuid: 'widget-solar-1',
      ownerWidgetSelector: 'widget-solar-charger',
      path: 'self.electrical.solar.charger-1.panelPower',
      enabled: true
    };
    const currentSeries: ISkipSeriesDefinition = {
      seriesId: 'widget-solar-1:solar:charger-1:current:default',
      seriesUuid: 'widget-solar-1:solar:charger-1:current:default',
      ownerWidgetUuid: 'widget-solar-1',
      ownerWidgetSelector: 'widget-solar-charger',
      path: 'self.electrical.solar.charger-1.current',
      enabled: true
    };

    const panelPowerDataset = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        borderColor: string;
        yAxisID: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(panelPowerSeries, 0);

    const currentDataset = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        borderColor: string;
        yAxisID: string;
        borderDash?: number[];
      } | null>;
    }).buildDatasetForSeries(currentSeries, 1);

    expect(panelPowerDataset).not.toBeNull();
    expect(currentDataset).not.toBeNull();
    expect(panelPowerDataset?.data[0].y).toBe(8.2);
    expect(panelPowerDataset?.yAxisID).toBe('yPower');
    expect(currentDataset?.yAxisID).toBe('yCurrent');
    expect(panelPowerDataset?.borderDash).toBeUndefined();
    expect(currentDataset?.borderDash).toBeUndefined();
    expect(panelPowerDataset?.borderColor).toBe(theme.blue);
    expect(currentDataset?.borderColor).toBe(theme.green);
  });

  it('does not apply convertUnitTo override for dual-axis series when path config is provided', async () => {
    const panelPowerSeries: ISkipSeriesDefinition = {
      seriesId: 'widget-solar-1:solar:charger-1:panelPower:default',
      seriesUuid: 'widget-solar-1:solar:charger-1:panelPower:default',
      ownerWidgetUuid: 'widget-solar-1',
      ownerWidgetSelector: 'widget-solar-charger',
      path: 'self.electrical.solar.charger-1.panelPower',
      enabled: true
    };

    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Solar History',
      widget: {
        uuid: 'widget-solar-1',
        type: 'widget-solar-charger',
        config: {
          displayName: 'Solar Charger',
          convertUnitTo: 'kW'
        }
      } as IWidget,
      seriesDefinitions: [panelPowerSeries]
    };

    const dataset = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        data: {
          x: number;
          y: number;
        }[];
        yAxisID: string;
      } | null>;
    }).buildDatasetForSeries(panelPowerSeries, 0);

    expect(convertToUnitMock).not.toHaveBeenCalled();
    expect(dataset?.yAxisID).toBe('yPower');
    expect(dataset?.data[0]?.y).toBeCloseTo(0.0145);
  });

  it('builds dual y-axes for solar graphs and colors axis titles by metric', () => {
    (component as unknown as {
      data: {
        widget: IWidget;
      };
      pendingDatasets: {
        yAxisID?: string;
      }[];
    }).data = {
      widget: {
        uuid: 'widget-solar-1',
        type: 'widget-solar-charger',
        config: {
          displayName: 'Solar Charger'
        }
      } as IWidget
    };

    (component as unknown as {
      pendingDatasets: {
        yAxisID?: string;
      }[];
    }).pendingDatasets = [{ yAxisID: 'yPower' }, { yAxisID: 'yCurrent' }];

    const scales = (component as unknown as {
      buildYScales: (unitLabel: string) => Record<string, unknown>;
    }).buildYScales('');

    expect(scales['yPower']).toBeDefined();
    expect(scales['yCurrent']).toBeDefined();
    expect(scales['y']).toBeUndefined();
    expect((scales['yPower'] as {
      title?: {
        color?: string;
      };
    }).title?.color).toBe(theme.blue);
    expect((scales['yCurrent'] as {
      title?: {
        color?: string;
      };
    }).title?.color).toBe(theme.green);
  });

  it('expands solar wildcard template paths into concrete history requests', async () => {
    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Solar History',
      widget: {
        uuid: 'widget-solar-1',
        type: 'widget-solar-charger',
        config: {
          displayName: 'Solar Charger'
        }
      } as IWidget,
      seriesDefinitions: [
        {
          seriesId: 'widget-solar-1:solar-template',
          seriesUuid: 'widget-solar-1:solar-template',
          ownerWidgetUuid: 'widget-solar-1',
          ownerWidgetSelector: 'widget-solar-charger',
          path: 'self.electrical.solar.*',
          expansionMode: 'solar-tree',
          familyKey: 'solar',
          allowedIds: ['charger-1'],
          enabled: true
        }
      ]
    };

    historyApiClientMock.getPaths.mockResolvedValue([
      'electrical.solar.charger-1.current',
      'electrical.solar.charger-1.panelPower',
      'electrical.solar.charger-1.voltage',
      'electrical.solar.charger-2.current',
      'electrical.solar.charger-2.panelPower'
    ]);

    await component.loadHistoryDatasets();

    const calls = historyApiClientMock.getValues.mock.calls.map((c: [{ paths: string }]) => c[0].paths);
    const panelPowerIdx = calls.findIndex((p: string) => p.includes('panelPower'));
    const currentIdx = calls.findIndex((p: string) => p.includes('.current'));

    expect(panelPowerIdx).toBeGreaterThanOrEqual(0);
    expect(currentIdx).toBeGreaterThanOrEqual(0);
    // panelPower is primary metric (index 0) so its request must precede current
    expect(panelPowerIdx).toBeLessThan(currentIdx);

    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.solar.charger-1.current:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.solar.charger-1.panelPower:average'
    }));
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.solar.charger-2.current:average'
    }));
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.solar.charger-2.panelPower:average'
    }));
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.solar.*:average'
    }));
  });

  it('expands BMS wildcard template paths for all configured allowedIds, including dotted IDs', async () => {
    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Battery History',
      widget,
      seriesDefinitions: [
        {
          seriesId: 'widget-bms-1:batteries-template',
          seriesUuid: 'widget-bms-1:batteries-template',
          ownerWidgetUuid: 'widget-bms-1',
          ownerWidgetSelector: 'widget-bms',
          path: 'self.electrical.batteries.*',
          expansionMode: 'bms-battery-tree',
          familyKey: 'batteries',
          allowedIds: ['bank.1', 'bank.2'],
          enabled: true
        }
      ]
    };

    historyApiClientMock.getPaths.mockResolvedValue([
      'electrical.batteries.bank.1.current',
      'electrical.batteries.bank.1.capacity.stateOfCharge',
      'electrical.batteries.bank.2.current',
      'electrical.batteries.bank.2.capacity.stateOfCharge',
      'electrical.batteries.bank.3.current'
    ]);

    await component.loadHistoryDatasets();

    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.batteries.bank.1.current:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.batteries.bank.1.capacity.stateOfCharge:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.batteries.bank.2.current:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.batteries.bank.2.capacity.stateOfCharge:average'
    }));
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.batteries.bank.3.current:average'
    }));
  });

  it('expands charger wildcard template paths using contract metric suffixes', async () => {
    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Charger History',
      widget: {
        uuid: 'widget-charger-1',
        type: 'widget-charger',
        config: {
          displayName: 'Charger'
        }
      } as IWidget,
      seriesDefinitions: [
        {
          seriesId: 'widget-charger-1:charger-template',
          seriesUuid: 'widget-charger-1:charger-template',
          ownerWidgetUuid: 'widget-charger-1',
          ownerWidgetSelector: 'widget-charger',
          path: 'self.electrical.chargers.*',
          expansionMode: 'charger-tree',
          familyKey: 'chargers',
          allowedIds: ['main'],
          enabled: true
        }
      ]
    };

    historyApiClientMock.getPaths.mockResolvedValue([
      'electrical.chargers.main.voltage',
      'electrical.chargers.main.current',
      'electrical.chargers.main.temperature',
      'electrical.chargers.aux.voltage',
    ]);

    await component.loadHistoryDatasets();

    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.chargers.main.voltage:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.chargers.main.current:average'
    }));
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.chargers.main.temperature:average'
    }));
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.chargers.aux.voltage:average'
    }));
  });

  it('expands inverter and alternator wildcard template paths using voltage/current metric suffixes', async () => {
    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Source-Aware History',
      widget: {
        uuid: 'widget-inverter-1',
        type: 'widget-inverter',
        config: {
          displayName: 'Inverter'
        }
      } as IWidget,
      seriesDefinitions: [
        {
          seriesId: 'widget-inverter-1:inverter-template',
          seriesUuid: 'widget-inverter-1:inverter-template',
          ownerWidgetUuid: 'widget-inverter-1',
          ownerWidgetSelector: 'widget-inverter',
          path: 'self.electrical.inverters.*',
          expansionMode: 'inverter-tree',
          familyKey: 'inverters',
          allowedIds: ['inv-1'],
          enabled: true
        },
        {
          seriesId: 'widget-alternator-1:alternator-template',
          seriesUuid: 'widget-alternator-1:alternator-template',
          ownerWidgetUuid: 'widget-alternator-1',
          ownerWidgetSelector: 'widget-alternator',
          path: 'self.electrical.alternators.*',
          expansionMode: 'alternator-tree',
          familyKey: 'alternators',
          allowedIds: ['alt-1'],
          enabled: true
        }
      ]
    };

    historyApiClientMock.getPaths.mockResolvedValue([
      'electrical.inverters.inv-1.voltage',
      'electrical.inverters.inv-1.current',
      'electrical.inverters.inv-1.frequency',
      'electrical.alternators.alt-1.voltage',
      'electrical.alternators.alt-1.current',
      'electrical.alternators.alt-1.frequency'
    ]);

    await component.loadHistoryDatasets();

    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.inverters.inv-1.voltage:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.inverters.inv-1.current:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.alternators.alt-1.voltage:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.alternators.alt-1.current:average'
    }));
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.inverters.inv-1.frequency:average'
    }));
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.alternators.alt-1.frequency:average'
    }));
  });

  it('expands AC wildcard template paths including line voltage/current/frequency metrics', async () => {
    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'AC History',
      widget: {
        uuid: 'widget-ac-1',
        type: 'widget-ac',
        config: {
          displayName: 'AC'
        }
      } as IWidget,
      seriesDefinitions: [
        {
          seriesId: 'widget-ac-1:ac-template',
          seriesUuid: 'widget-ac-1:ac-template',
          ownerWidgetUuid: 'widget-ac-1',
          ownerWidgetSelector: 'widget-ac',
          path: 'self.electrical.ac.*',
          expansionMode: 'ac-tree',
          familyKey: 'ac',
          allowedIds: ['shore'],
          enabled: true
        }
      ]
    };

    historyApiClientMock.getPaths.mockResolvedValue([
      'electrical.ac.shore.line1.voltage',
      'electrical.ac.shore.line1.current',
      'electrical.ac.shore.line1.frequency',
      'electrical.ac.shore.line2.voltage',
      'electrical.ac.shore.line2.current',
      'electrical.ac.shore.line2.frequency',
      'electrical.ac.generator.line1.voltage'
    ]);

    await component.loadHistoryDatasets();

    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.ac.shore.line1.voltage:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.ac.shore.line1.current:average'
    }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.ac.shore.line1.frequency:average'
    }));
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.ac.generator.line1.voltage:average'
    }));
  });

  it('builds AC scales with frequency on the left axis', () => {
    (component as unknown as {
      data: {
        widget: IWidget;
      };
      pendingDatasets: {
        yAxisID?: string;
      }[];
      buildYScales: (unitLabel: string) => Record<string, unknown>;
    }).data = {
      widget: {
        uuid: 'widget-ac-1',
        type: 'widget-ac',
        config: {
          displayName: 'AC'
        }
      } as IWidget
    };

    (component as unknown as {
      pendingDatasets: {
        yAxisID?: string;
      }[];
    }).pendingDatasets = [{ yAxisID: 'yVoltage' }, { yAxisID: 'yCurrent' }, { yAxisID: 'yFrequency' }];

    const scales = (component as unknown as {
      buildYScales: (unitLabel: string) => Record<string, unknown>;
    }).buildYScales('');

    expect(scales['yVoltage']).toBeDefined();
    expect(scales['yCurrent']).toBeDefined();
    expect(scales['yFrequency']).toBeDefined();
    expect((scales['yVoltage'] as { position?: string }).position).toBe('left');
    expect((scales['yCurrent'] as { position?: string }).position).toBe('right');
    expect((scales['yFrequency'] as { position?: string }).position).toBe('left');
  });

  it('enumerates a template concrete visible only in the retention window, not the short display window', async () => {
    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Solar History',
      widget: {
        uuid: 'widget-solar-1',
        type: 'widget-solar-charger',
        config: {
          displayName: 'Solar Charger'
        }
      } as IWidget,
      seriesDefinitions: [
        {
          seriesId: 'widget-solar-1:solar-template',
          seriesUuid: 'widget-solar-1:solar-template',
          ownerWidgetUuid: 'widget-solar-1',
          ownerWidgetSelector: 'widget-solar-charger',
          path: 'self.electrical.solar.*',
          expansionMode: 'solar-tree',
          familyKey: 'solar',
          allowedIds: ['charger-1'],
          retentionDurationMs: 24 * 60 * 60 * 1000,
          enabled: true
        }
      ]
    };

    // The briefly-quiet device only shows up when paths are enumerated over the 24h retention window;
    // the short 1h display window would omit it.
    historyApiClientMock.getPaths.mockImplementation(({ duration }: { duration: string }) =>
      Promise.resolve(duration === 'PT86400S'
        ? ['electrical.solar.charger-1.panelPower', 'electrical.solar.charger-1.current']
        : []));

    await component.loadHistoryDatasets();

    expect(historyApiClientMock.getPaths).toHaveBeenCalledWith(expect.objectContaining({ duration: 'PT86400S' }));
    expect(historyApiClientMock.getPaths).not.toHaveBeenCalledWith(expect.objectContaining({ duration: 'PT1H' }));
    expect(historyApiClientMock.getValues).toHaveBeenCalledWith(expect.objectContaining({
      paths: 'electrical.solar.charger-1.panelPower:average'
    }));
  });

  it('widens only the enumeration window while leaving the chart data window at the display window', async () => {
    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Solar History',
      widget: {
        uuid: 'widget-solar-1',
        type: 'widget-solar-charger',
        config: {
          displayName: 'Solar Charger'
        }
      } as IWidget,
      seriesDefinitions: [
        {
          seriesId: 'widget-solar-1:solar-template',
          seriesUuid: 'widget-solar-1:solar-template',
          ownerWidgetUuid: 'widget-solar-1',
          ownerWidgetSelector: 'widget-solar-charger',
          path: 'self.electrical.solar.*',
          expansionMode: 'solar-tree',
          familyKey: 'solar',
          allowedIds: ['charger-1'],
          retentionDurationMs: 48 * 60 * 60 * 1000,
          enabled: true
        }
      ]
    };

    historyApiClientMock.getPaths.mockResolvedValue([
      'electrical.solar.charger-1.panelPower',
      'electrical.solar.charger-1.current'
    ]);

    await component.loadHistoryDatasets();

    // Enumeration follows the series' 48h retention window, decoupled from the display window.
    expect(historyApiClientMock.getPaths).toHaveBeenCalledWith(expect.objectContaining({ duration: 'PT172800S' }));

    // The graph data fetch still uses the 1-hour display window for every concrete.
    const valueDurations = historyApiClientMock.getValues.mock.calls.map((call: [{ duration: string }]) => call[0].duration);
    expect(valueDurations.length).toBeGreaterThan(0);
    expect(valueDurations.every((duration: string) => duration === 'PT1H')).toBe(true);
    expect(historyApiClientMock.getValues).not.toHaveBeenCalledWith(expect.objectContaining({ duration: 'PT172800S' }));
  });

  it('falls back to the 24h default enumeration window when the series carries no usable retention', async () => {
    const baseTemplate = {
      seriesId: 'widget-solar-1:solar-template',
      seriesUuid: 'widget-solar-1:solar-template',
      ownerWidgetUuid: 'widget-solar-1',
      ownerWidgetSelector: 'widget-solar-charger' as const,
      path: 'self.electrical.solar.*',
      expansionMode: 'solar-tree' as const,
      familyKey: 'solar' as const,
      allowedIds: ['charger-1'],
      enabled: true
    };

    const solarWidget = {
      uuid: 'widget-solar-1',
      type: 'widget-solar-charger',
      config: {
        displayName: 'Solar Charger'
      }
    } as IWidget;

    historyApiClientMock.getPaths.mockResolvedValue([
      'electrical.solar.charger-1.panelPower',
      'electrical.solar.charger-1.current'
    ]);

    // Absent retention, plus every guard-falsy value, must collapse to the 24h default window.
    const unusableRetentions: (number | null | undefined)[] = [undefined, null, 0, -1, Number.NaN];

    for (const retentionDurationMs of unusableRetentions) {
      historyApiClientMock.getPaths.mockClear();
      (component as unknown as {
        data: {
          title: string;
          widget: IWidget;
          seriesDefinitions: ISkipSeriesDefinition[];
        };
      }).data = {
        title: 'Solar History',
        widget: solarWidget,
        seriesDefinitions: [
          retentionDurationMs === undefined
            ? { ...baseTemplate }
            : { ...baseTemplate, retentionDurationMs }
        ]
      };

      await component.loadHistoryDatasets();

      expect(historyApiClientMock.getPaths).toHaveBeenCalledWith(expect.objectContaining({ duration: 'PT86400S' }));
    }
  });

  it('converts a display path with the server-resolved measure, not the stored convertUnitTo', async () => {
    resolvePathMeasureMock.mockReturnValue('knots');
    convertToUnitMock.mockImplementation((unit: string, value: number) => unit === 'knots' ? value * 2 : value);

    const displaySeries: ISkipSeriesDefinition = {
      seriesId: 'widget-numeric-1:speed:default',
      seriesUuid: 'widget-numeric-1:speed:default',
      ownerWidgetUuid: 'widget-numeric-1',
      ownerWidgetSelector: 'widget-numeric',
      path: 'self.navigation.speedThroughWater',
      enabled: true
    };

    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Speed History',
      widget: {
        uuid: 'widget-numeric-1',
        type: 'widget-numeric',
        config: {
          displayName: 'Speed',
          paths: {
            numericPath: {
              description: 'Numeric Data',
              path: 'self.navigation.speedThroughWater',
              source: null,
              pathType: 'number',
              isPathConfigurable: true,
              convertUnitTo: 'kph',
              showConvertUnitTo: true,
              sampleTime: 500
            }
          }
        }
      } as IWidget,
      seriesDefinitions: [displaySeries]
    };

    const dataset = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        data: { x: number; y: number }[];
      } | null>;
    }).buildDatasetForSeries(displaySeries, 0);

    expect(resolvePathMeasureMock).toHaveBeenCalledWith('self.navigation.speedThroughWater');
    expect(convertToUnitMock).toHaveBeenCalledWith('knots', 14.5);
    expect(convertToUnitMock).not.toHaveBeenCalledWith('kph', 14.5);
    expect(dataset?.data[0].y).toBe(29);
  });

  it('labels the primary axis from the server-resolved measure symbol', () => {
    resolvePathMeasureMock.mockReturnValue('knots');
    getUnitDisplaySymbolMock.mockImplementation((measure: string) => measure === 'knots' ? 'kn' : measure);

    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Speed History',
      widget: {
        uuid: 'widget-numeric-1',
        type: 'widget-numeric',
        config: {
          displayName: 'Speed',
          paths: {
            numericPath: {
              description: 'Numeric Data',
              path: 'self.navigation.speedThroughWater',
              source: null,
              pathType: 'number',
              isPathConfigurable: true,
              convertUnitTo: 'kph',
              showConvertUnitTo: true,
              sampleTime: 500
            }
          }
        }
      } as IWidget,
      seriesDefinitions: []
    };

    const label = (component as unknown as {
      getPrimaryAxisUnitLabel: () => string;
    }).getPrimaryAxisUnitLabel();

    expect(resolvePathMeasureMock).toHaveBeenCalledWith('self.navigation.speedThroughWater');
    expect(getUnitDisplaySymbolMock).toHaveBeenCalledWith('knots');
    expect(label).toBe('kn');
  });

  it('keeps the stored convertUnitTo for a structural path and never resolves a server measure', async () => {
    convertToUnitMock.mockImplementation((_unit: string, value: number) => value);

    const structuralSeries: ISkipSeriesDefinition = {
      seriesId: 'widget-numeric-1:cog:default',
      seriesUuid: 'widget-numeric-1:cog:default',
      ownerWidgetUuid: 'widget-numeric-1',
      ownerWidgetSelector: 'widget-numeric',
      path: 'self.navigation.courseOverGroundTrue',
      enabled: true
    };

    (component as unknown as {
      data: {
        title: string;
        widget: IWidget;
        seriesDefinitions: ISkipSeriesDefinition[];
      };
    }).data = {
      title: 'Course History',
      widget: {
        uuid: 'widget-numeric-1',
        type: 'widget-numeric',
        config: {
          displayName: 'Course',
          paths: {
            numericPath: {
              description: 'Numeric Data',
              path: 'self.navigation.courseOverGroundTrue',
              source: null,
              pathType: 'number',
              isPathConfigurable: true,
              convertUnitTo: 'deg',
              showConvertUnitTo: false,
              sampleTime: 500
            }
          }
        }
      } as IWidget,
      seriesDefinitions: [structuralSeries]
    };

    const dataset = await (component as unknown as {
      buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{
        data: { x: number; y: number }[];
      } | null>;
    }).buildDatasetForSeries(structuralSeries, 0);

    expect(resolvePathMeasureMock).not.toHaveBeenCalled();
    expect(convertToUnitMock).toHaveBeenCalledWith('deg', 14.5);
    expect(dataset?.data[0].y).toBe(14.5);
  });

  describe('series colour of a widget without a dual-axis family', () => {
    const speedSeries: ISkipSeriesDefinition = {
      seriesId: 'widget-numeric-1:speed:default',
      seriesUuid: 'widget-numeric-1:speed:default',
      ownerWidgetUuid: 'widget-numeric-1',
      ownerWidgetSelector: 'widget-numeric',
      path: 'self.navigation.speedThroughWater',
      enabled: true
    };

    async function firstSeriesColor(color: string | undefined): Promise<string | undefined> {
      (component as unknown as { data: { title: string; widget: IWidget; seriesDefinitions: ISkipSeriesDefinition[] } }).data = {
        title: 'Speed History',
        widget: { uuid: 'widget-numeric-1', type: 'widget-numeric', config: { displayName: 'Speed', color } } as IWidget,
        seriesDefinitions: [speedSeries]
      };
      const dataset = await (component as unknown as {
        buildDatasetForSeries: (series: ISkipSeriesDefinition, index: number) => Promise<{ borderColor: string } | null>;
      }).buildDatasetForSeries(speedSeries, 0);
      return dataset?.borderColor;
    }

    it('draws in blue when the widget has no colour option', async () => {
      expect(await firstSeriesColor(undefined)).toBe(theme.blue);
    });

    it('draws in the widget\'s colour option', async () => {
      expect(await firstSeriesColor('green')).toBe(theme.green);
      expect(await firstSeriesColor('contrast')).toBe(theme.contrast);
    });
  });

  describe('pointer paths', () => {
    const series = (path: string): ISkipSeriesDefinition => ({
      seriesId: `widget-numeric-1:${path}`,
      seriesUuid: `widget-numeric-1:${path}`,
      ownerWidgetUuid: 'widget-numeric-1',
      ownerWidgetSelector: 'widget-numeric',
      path,
      enabled: true
    });
    const ts = '2026-09-24T10:00:00Z';

    beforeEach(() => {
      const realMapper = new HistoryToGraphMapperService();
      historyMapperMock.mapValuesToChartDatapoints.mockImplementation(
        (response: IHistoryValuesResponse, options: { domain: GraphStatsDomain }) => realMapper.mapValuesToChartDatapoints(response, options)
      );
      historyApiClientMock.getValues.mockImplementation(({ paths }: { paths: string }): Promise<IHistoryValuesResponse> => {
        const [path, method] = paths.split(':');
        const value = path === 'navigation.attitude' ? { roll: -0.0384, pitch: 0.0091, yaw: null } : 3.2;
        return Promise.resolve({ context: 'vessels.self', range: { from: ts, to: ts }, values: [{ path, method: method as 'last' | 'avg' }], data: [[ts, value]] });
      });
    });

    async function loadDatasets(paths: string[]): Promise<{ label: string; data: { y: number | null }[] }[]> {
      (component as unknown as { data: { title: string; widget: IWidget; seriesDefinitions: ISkipSeriesDefinition[] } }).data = {
        title: 'Attitude History',
        widget: { uuid: 'widget-numeric-1', type: 'widget-numeric', config: { displayName: 'Attitude' } } as IWidget,
        seriesDefinitions: paths.map(series)
      };
      await component.loadHistoryDatasets();
      return (component as unknown as { pendingDatasets: { label: string; data: { y: number | null }[] }[] }).pendingDatasets;
    }

    it('queries the base path with :last for a pointer series and :average for a plain one', async () => {
      await loadDatasets(['self.navigation.attitude#/roll', 'self.navigation.speedThroughWater']);

      const requested = historyApiClientMock.getValues.mock.calls.map(([query]) => query.paths);
      expect(requested).toEqual(['navigation.attitude:last', 'navigation.speedThroughWater:average']);
    });

    it('graphs the field from each object row, as two series labelled by their full paths', async () => {
      const datasets = await loadDatasets(['self.navigation.attitude#/roll', 'self.navigation.attitude#/pitch']);

      expect(datasets.map(d => d.label)).toEqual(['navigation.attitude#/roll', 'navigation.attitude#/pitch']);
      expect(datasets.map(d => d.data[0].y)).toEqual([-0.0384, 0.0091]);
    });

    it('requests nothing for a malformed pointer', async () => {
      const datasets = await loadDatasets(['self.navigation.attitude#roll']);

      expect(historyApiClientMock.getValues).not.toHaveBeenCalled();
      expect(datasets).toEqual([]);
    });
  });
});
