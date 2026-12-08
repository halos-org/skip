import type { Mock } from "vitest";
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, input, signal } from '@angular/core';
import { of } from 'rxjs';
import { WidgetHost2Component } from './widget-host2.component';
import { DialogService } from '../../services/dialog.service';
import { DashboardService } from '../../services/dashboard.service';
import { WidgetService } from '../../services/widget.service';
import { AppService } from '../../services/app-service';
import { DashboardHistorySeriesSyncService } from '../../services/dashboard-history-series-sync.service';
import { uiEventService } from '../../services/uiEvent.service';
import { UnitsService } from '../../services/units.service';
import { IWidget, IWidgetSvcConfig } from '../../interfaces/widgets-interface';
import { WidgetRuntimeDirective } from '../../directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../directives/widget-streams.directive';

@Component({ selector: 'stub-widget', template: '' })
class StubWidgetComponent {
    public static readonly DEFAULT_CONFIG = {};
    public static readonly OPTION_UNITS = { 'displayScale.upper': 'm/s' };
    public readonly id = input<string>();
    public readonly type = input<string>();
    public readonly theme = input<unknown>();
}

class DashboardServiceStub {
    public readonly isDashboardStatic = signal<boolean>(true);
    public readonly layoutEditCanceled = signal<number>(0);
    public readonly dashboards = signal([]);
    public readonly activeDashboard = signal(0);
    public deleteWidget = vi.fn();
    public duplicateWidget = vi.fn();
    public copyWidget = vi.fn();
    public cutWidget = vi.fn();
}

describe('WidgetHost2Component', () => {
    let fixture: ComponentFixture<WidgetHost2Component>;
    let component: WidgetHost2Component;
    let dashboard: DashboardServiceStub;
    let dialogServiceMock: {
        openWidgetOptions: Mock;
        openWidgetHistoryDialog: Mock;
    };
    let historySyncMock: {
        resolveSeriesForWidget: Mock;
    };
    let testWidget: IWidget;

    beforeEach(async () => {
        dashboard = new DashboardServiceStub();
        dialogServiceMock = {
            openWidgetOptions: vi.fn().mockReturnValue({ afterClosed: () => of(null) }),
            openWidgetHistoryDialog: vi.fn().mockReturnValue({ afterClosed: () => of(null) })
        };
        historySyncMock = {
            resolveSeriesForWidget: vi.fn().mockReturnValue([
                {
                    seriesId: 'widget-1:auto:navigation-speedthroughwater:default',
                    seriesUuid: 'widget-1:navigation-speedthroughwater:default',
                    ownerWidgetUuid: 'widget-1',
                    ownerWidgetSelector: 'widget-numeric',
                    path: 'navigation.speedThroughWater',
                    source: 'default',
                    timeScale: 'minute',
                    period: 10,
                    sampleTime: 1000,
                    enabled: true
                }
            ])
        };

        await TestBed.configureTestingModule({
            imports: [WidgetHost2Component],
            providers: [
                { provide: DashboardService, useValue: dashboard },
                { provide: DialogService, useValue: dialogServiceMock },
                {
                    provide: UnitsService,
                    useValue: {
                        convertToUnit: (_unit: string, value: number) => value
                    }
                },
                {
                    provide: WidgetService,
                    useValue: {
                        getComponentType: vi.fn().mockResolvedValue(StubWidgetComponent),
                        getWidgetName: vi.fn().mockReturnValue(undefined),
                        getOptionUnits: vi.fn()
                    }
                },
                {
                    provide: AppService,
                    useValue: {
                        cssThemeColorRoles$: of({})
                    }
                },
                {
                    provide: uiEventService,
                    useValue: {
                        isDragging: signal(false)
                    }
                },
                { provide: DashboardHistorySeriesSyncService, useValue: historySyncMock }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(WidgetHost2Component);
        component = fixture.componentInstance;
        testWidget = {
            uuid: 'widget-1',
            type: 'widget-numeric',
            config: {
                displayName: 'STW',
                timeScale: 'minute',
                period: 10,
                paths: {
                    numericPath: {
                        description: 'Speed Through Water',
                        path: 'navigation.speedThroughWater',
                        source: 'default',
                        pathType: 'number',
                        isPathConfigurable: true
                    }
                }
            }
        } as unknown as IWidget;
        (component as unknown as {
            widgetProperties: IWidget;
        }).widgetProperties = testWidget;
    });

    it('opens history dialog on long-press when dashboard is locked', async () => {
        dashboard.isDashboardStatic.set(true);

        component.onWidgetLongPress(new CustomEvent('press'));
        await Promise.resolve();

        expect(historySyncMock.resolveSeriesForWidget).toHaveBeenCalledWith(testWidget);
        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledTimes(1);
        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledWith(expect.objectContaining({
            title: 'STW',
            widget: testWidget
        }));
    });

    it('does not open history dialog on long-press when dashboard is unlocked', async () => {
        dashboard.isDashboardStatic.set(false);

        component.onWidgetLongPress(new CustomEvent('press'));
        await Promise.resolve();

        expect(historySyncMock.resolveSeriesForWidget).not.toHaveBeenCalled();
        expect(dialogServiceMock.openWidgetHistoryDialog).not.toHaveBeenCalled();
    });

    it('ignores options dialog open request when dashboard is locked', async () => {
        dashboard.isDashboardStatic.set(true);

        await component.openWidgetOptions(new Event('dblclick'));

        expect(dialogServiceMock.openWidgetOptions).not.toHaveBeenCalled();
    });

    it('tells the options dialog which widget type it edits', async () => {
        dashboard.isDashboardStatic.set(false);

        await component.openWidgetOptions(new Event('dblclick'));

        expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledWith(expect.objectContaining({
            config: expect.objectContaining({ widgetType: 'widget-numeric', displayName: 'STW' })
        }));
    });

    // The dialog reads the type's SI options from WidgetService, which knows them only once the
    // widget's chunk has loaded.
    it('opens options requested during the widget load once its option units are known', async () => {
        dashboard.isDashboardStatic.set(false);
        const widgetService = TestBed.inject(WidgetService) as unknown as { getComponentType: Mock; getOptionUnits: Mock };
        let finishLoad: () => void = () => undefined;
        let loaded = false;
        widgetService.getComponentType.mockReturnValue(new Promise(resolve => {
            finishLoad = () => { loaded = true; resolve(StubWidgetComponent); };
        }));
        widgetService.getOptionUnits.mockImplementation(() => loaded ? StubWidgetComponent.OPTION_UNITS : undefined);
        let unitsAtOpen: unknown;
        dialogServiceMock.openWidgetOptions.mockImplementation(() => {
            unitsAtOpen = widgetService.getOptionUnits('widget-numeric');
            return { afterClosed: () => of(null) };
        });

        const opening = component.openWidgetOptions(new Event('dblclick'));
        await Promise.resolve();
        expect(dialogServiceMock.openWidgetOptions).not.toHaveBeenCalled();

        finishLoad();
        await opening;
        expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledTimes(1);
        expect(unitsAtOpen).toEqual(StubWidgetComponent.OPTION_UNITS);
    });

    it('opens no options dialog when the widget failed to load, and opens one once it loads', async () => {
        dashboard.isDashboardStatic.set(false);
        const widgetService = TestBed.inject(WidgetService) as unknown as { getComponentType: Mock };
        widgetService.getComponentType.mockResolvedValueOnce(undefined);

        await component.openWidgetOptions(new Event('dblclick'));
        expect(dialogServiceMock.openWidgetOptions).not.toHaveBeenCalled();

        await component.openWidgetOptions(new Event('dblclick'));
        expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledTimes(1);
    });

    it('opens the action menu on single-tap when the dashboard is unlocked', () => {
        dashboard.isDashboardStatic.set(false);
        const openMenu = vi.spyOn(component as unknown as { openActionMenu: (x: number, y: number) => void }, 'openActionMenu').mockImplementation(() => undefined);

        component.onSingleTap(new CustomEvent('tap', { detail: { center: { x: 30, y: 40 } } }));

        expect(openMenu).toHaveBeenCalledWith(30, 40);
    });

    it('does not open the action menu on single-tap when the dashboard is locked', () => {
        dashboard.isDashboardStatic.set(true);
        const openMenu = vi.spyOn(component as unknown as { openActionMenu: (x: number, y: number) => void }, 'openActionMenu').mockImplementation(() => undefined);

        component.onSingleTap(new CustomEvent('tap', { detail: { center: { x: 30, y: 40 } } }));

        expect(openMenu).not.toHaveBeenCalled();
    });

    it('does not open the action menu on single-tap while a drag is in flight', () => {
        dashboard.isDashboardStatic.set(false);
        TestBed.inject(uiEventService).isDragging.set(true);
        const openMenu = vi.spyOn(component as unknown as { openActionMenu: (x: number, y: number) => void }, 'openActionMenu').mockImplementation(() => undefined);

        component.onSingleTap(new CustomEvent('tap', { detail: { center: { x: 30, y: 40 } } }));

        expect(openMenu).not.toHaveBeenCalled();
    });

    it('routes the Settings action to the widget options dialog', async () => {
        dashboard.isDashboardStatic.set(false);

        (component as unknown as { onWidgetAction: (id: string) => void }).onWidgetAction('settings');
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledTimes(1);
    });

    it('routes the Delete action to the dashboard service', () => {
        (component as unknown as { onWidgetAction: (id: string) => void }).onWidgetAction('delete');

        expect(dashboard.deleteWidget).toHaveBeenCalledWith('widget-1');
    });

    it('does not open history dialog when widget has no numeric paths', async () => {
        dashboard.isDashboardStatic.set(true);
        testWidget.config.paths = {
            textPath: {
                description: 'State',
                path: 'navigation.state',
                source: null,
                pathType: 'string',
                isPathConfigurable: true
            }
        };

        component.onWidgetLongPress(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetHistoryDialog).not.toHaveBeenCalled();
    });

    it('does not open history dialog when supportAutomaticHistoricalSeries is false', async () => {
        dashboard.isDashboardStatic.set(true);
        testWidget.config.supportAutomaticHistoricalSeries = false;

        component.onWidgetLongPress(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetHistoryDialog).not.toHaveBeenCalled();
    });

    it('does not open history dialog when resolved series is inactive', async () => {
        dashboard.isDashboardStatic.set(true);
        historySyncMock.resolveSeriesForWidget.mockReturnValue([
            {
                seriesId: 'widget-1:auto:navigation-speedthroughwater:default',
                seriesUuid: 'widget-1:navigation-speedthroughwater:default',
                ownerWidgetUuid: 'widget-1',
                ownerWidgetSelector: 'widget-numeric',
                path: 'navigation.speedThroughWater',
                source: 'default',
                sampleTime: 1000,
                enabled: false
            }
        ]);

        component.onWidgetLongPress(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetHistoryDialog).not.toHaveBeenCalled();
    });

    it('opens history dialog for widget-bms with the unexpanded template series', async () => {
        dashboard.isDashboardStatic.set(true);
        testWidget.type = 'widget-bms';
        testWidget.config = {
            displayName: 'BMS',
        };

        const templateSeries = [
            {
                seriesId: 'widget-1:bms-template',
                seriesUuid: 'widget-1:bms-template',
                ownerWidgetUuid: 'widget-1',
                ownerWidgetSelector: 'widget-bms',
                path: 'self.electrical.batteries.*',
                expansionMode: 'bms-battery-tree',
                enabled: true
            }
        ];
        historySyncMock.resolveSeriesForWidget.mockReturnValue(templateSeries);

        component.onWidgetLongPress(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();

        expect(historySyncMock.resolveSeriesForWidget).toHaveBeenCalledWith(testWidget);
        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledTimes(1);
        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledWith(expect.objectContaining({
            title: 'BMS',
            widget: testWidget,
            seriesDefinitions: templateSeries
        }));
    });

    it('opens history dialog for widget-solar-charger with the unexpanded template series', async () => {
        dashboard.isDashboardStatic.set(true);
        testWidget.type = 'widget-solar-charger';
        testWidget.config = {
            displayName: 'Solar Charger',
            solarCharger: {
                trackedDevices: [],
                optionsById: {}
            }
        } as IWidget['config'];

        const templateSeries = [
            {
                seriesId: 'widget-1:solar-template',
                seriesUuid: 'widget-1:solar-template',
                ownerWidgetUuid: 'widget-1',
                ownerWidgetSelector: 'widget-solar-charger',
                path: 'self.electrical.solar.*',
                expansionMode: 'solar-tree',
                enabled: true
            }
        ];
        historySyncMock.resolveSeriesForWidget.mockReturnValue(templateSeries);

        component.onWidgetLongPress(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();

        expect(historySyncMock.resolveSeriesForWidget).toHaveBeenCalledWith(testWidget);
        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledTimes(1);
        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledWith(expect.objectContaining({
            title: 'Solar Charger',
            widget: testWidget,
            seriesDefinitions: templateSeries
        }));
    });


    it('auto-opens options once on init for brand-new widgets', async () => {
        dashboard.isDashboardStatic.set(false);
        testWidget.autoOpenOptionsOnCreate = true;

        fixture.detectChanges();
        await new Promise(resolve => setTimeout(resolve));

        expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledTimes(1);
        expect(testWidget.autoOpenOptionsOnCreate).toBeUndefined();
    });

    it('does not auto-open options on init when create flag is absent (duplicate/paste flows)', async () => {
        dashboard.isDashboardStatic.set(false);

        fixture.detectChanges();
        await new Promise(resolve => setTimeout(resolve));

        expect(dialogServiceMock.openWidgetOptions).not.toHaveBeenCalled();
    });

    it('keeps widget config unchanged when auto-open options dialog is canceled', async () => {
        dashboard.isDashboardStatic.set(false);
        testWidget.autoOpenOptionsOnCreate = true;
        const configSnapshot = JSON.parse(JSON.stringify(testWidget.config));

        dialogServiceMock.openWidgetOptions.mockReturnValue({ afterClosed: () => of(null) });

        fixture.detectChanges();
        await new Promise(resolve => setTimeout(resolve));

        expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledTimes(1);
        expect(testWidget.config).toEqual(configSnapshot);
    });

    async function mountedWidgetElement(): Promise<HTMLElement> {
        fixture.detectChanges();
        await fixture.whenStable();
        const element = (fixture.nativeElement as HTMLElement).querySelector('stub-widget');
        if (!(element instanceof HTMLElement)) throw new Error('widget element not created');
        return element;
    }

    it('sets the accent of the primary colour option on the widget element, not of bgColor', async () => {
        testWidget.config = { ...testWidget.config, color: 'blue', bgColor: 'green' } as IWidgetSvcConfig;

        const element = await mountedWidgetElement();

        expect(element.style.getPropertyValue('--skip-accent')).toBe('var(--skip-palette-blue)');
        expect(element.style.getPropertyValue('--skip-accent-dim')).toBe('var(--skip-palette-blue-dim)');
        expect(element.style.getPropertyValue('--skip-accent-dimmer')).toBe('var(--skip-palette-blue-dimmer)');
        expect(element.style.getPropertyValue('--skip-on-accent')).toBe('var(--skip-on-palette-blue)');
    });

    it('sets the contrast accent on a widget without a colour option', async () => {
        const element = await mountedWidgetElement();

        expect(element.style.getPropertyValue('--skip-accent')).toBe('var(--skip-on-surface)');
        expect(element.style.getPropertyValue('--skip-on-accent')).toBe('var(--skip-surface)');
    });

    it('updates the accent on the same element when the colour option changes', async () => {
        testWidget.config = { ...testWidget.config, color: 'blue' } as IWidgetSvcConfig;
        const element = await mountedWidgetElement();

        component.reconfigure({ ...testWidget.config, color: 'green' } as IWidgetSvcConfig);
        fixture.detectChanges();
        await fixture.whenStable();

        expect((fixture.nativeElement as HTMLElement).querySelector('stub-widget')).toBe(element);
        expect(element.style.getPropertyValue('--skip-accent')).toBe('var(--skip-palette-green)');
        expect(element.style.getPropertyValue('--skip-on-accent')).toBe('var(--skip-on-palette-green)');
    });

    // A re-pointed widget reads the configured path from the runtime options while the streams
    // diff replays the new path's sample, so the runtime must hold the new config first.
    it('updates the runtime options before re-diffing the streams on reconfigure', () => {
        const runtime = fixture.debugElement.injector.get(WidgetRuntimeDirective);
        const streams = fixture.debugElement.injector.get(WidgetStreamsDirective);
        const applyDiff = streams.applyStreamsConfigDiff.bind(streams);
        let pathDuringDiff: string | undefined;
        vi.spyOn(streams, 'applyStreamsConfigDiff').mockImplementation((cfg: IWidgetSvcConfig | undefined) => {
            pathDuringDiff = runtime.options()?.paths?.['numericPath']?.path;
            applyDiff(cfg);
        });
        const repointed = structuredClone(testWidget.config) as IWidgetSvcConfig;
        const paths = repointed.paths as Record<string, { path: string }>;
        paths['numericPath'].path = 'navigation.speedOverGround';

        component.reconfigure(repointed);

        expect(streams.applyStreamsConfigDiff).toHaveBeenCalledTimes(1);
        expect(pathDuringDiff).toBe('navigation.speedOverGround');
    });
});
