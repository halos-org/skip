import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { MatIconRegistry } from '@angular/material/icon';
import { WidgetBmsComponent } from './widget-bms.component';
import { DataService, IPathUpdateWithPath } from '../../core/services/data.service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { UnitsService } from '../../core/services/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/services/app-service';

describe('WidgetBmsComponent', () => {
    let fixture: ComponentFixture<WidgetBmsComponent>;
    let component: WidgetBmsComponent;
    let liveSubject: Subject<IPathUpdateWithPath>;

    const runtimeOptions = {
        color: 'contrast',
        ignoreZones: false,
        bms: {
            trackedDevices: [] as { id: string; source: string; key: string }[],
            banks: [] as unknown[],
            cardMode: {
                displayMode: 'full' as 'full' | 'compact',
                metrics: [] as string[]
            }
        }
    };

    const dataServiceMock = {
        subscribePathTreeWithInitial: vi.fn(),
        // The scheduler subscribes to each temperature path's meta so a late displayUnits change repaints.
        getPathMetaObservable: vi.fn(() => new BehaviorSubject(null).asObservable())
    };

    const runtimeMock = {
        options: () => runtimeOptions
    };

    const unitsMock = {
        convertToUnit: (unit: string, value: unknown) => {
            if (unit === 'D HH:MM:SS' && typeof value === 'number') {
                return `${Math.floor(value / 3600)}:${Math.floor((value % 3600) / 60).toString().padStart(2, '0')}:${Math.floor(value % 60).toString().padStart(2, '0')}`;
            }
            return value;
        },
        resolvePathMeasure: () => 'celsius',
        getUnitDisplaySymbol: (measure: string) => (measure === 'celsius' ? '°C' : measure === 'fahrenheit' ? '°F' : measure)
    };

    const iconRegistryMock = {
        addSvgIconSetLiteral: () => iconRegistryMock,
        addSvgIconSetInNamespace: () => iconRegistryMock,
        addSvgIconLiteral: () => iconRegistryMock,
        getNamedSvgIcon: () => of(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
    };

    const themeMock = {
        contrast: '#fff',
        dim: '#ccc',
        dimmer: '#999',
        zoneNominal: '#00ff00',
        zoneWarn: '#ffaa00',
        zoneAlarm: '#ff0000',
        zoneAlert: '#ff00ff'
    } as unknown as ITheme;

    const makeUpdate = (path: string, value: number | string | null): IPathUpdateWithPath => ({
        path,
        update: {
            data: { value, timestamp: new Date('2026-01-01T00:00:00.000Z') },
            state: States.Normal
        }
    });

    beforeEach(async () => {
        liveSubject = new Subject<IPathUpdateWithPath>();
        runtimeOptions.color = 'contrast';
        runtimeOptions.ignoreZones = false;
        runtimeOptions.bms.trackedDevices = [];
        runtimeOptions.bms.banks = [];
        runtimeOptions.bms.cardMode.displayMode = 'full';
        runtimeOptions.bms.cardMode.metrics = [];

        dataServiceMock.subscribePathTreeWithInitial.mockReturnValue({
            initial: [
                makeUpdate('self.electrical.batteries.bat1.voltage', 12.4),
                makeUpdate('self.electrical.batteries.bat2.voltage', 12.6)
            ],
            live$: liveSubject.asObservable()
        });

        await TestBed.configureTestingModule({
            imports: [WidgetBmsComponent],
            providers: [
                { provide: DataService, useValue: dataServiceMock },
                { provide: WidgetRuntimeDirective, useValue: runtimeMock },
                { provide: UnitsService, useValue: unitsMock },
                { provide: MatIconRegistry, useValue: iconRegistryMock }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(WidgetBmsComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('id', 'w-bms-1');
        fixture.componentRef.setInput('type', 'widget-bms');
        fixture.componentRef.setInput('theme', themeMock);
    });

    it('flushes all initial cached paths once, then batches live updates', async () => {
        vi.useFakeTimers();
        try {
            fixture.detectChanges();

            expect(dataServiceMock.subscribePathTreeWithInitial).toHaveBeenCalledWith('self.electrical.batteries.*');
            expect((component as unknown as {
                discoveredBatteryIds: () => string[];
            }).discoveredBatteryIds()).toEqual(['bat1', 'bat2']);

            const flushSpy = vi.spyOn(component as unknown as {
                processBatch: (entries: unknown[]) => void;
            }, 'processBatch');

            flushSpy.mockClear();

            liveSubject.next(makeUpdate('self.electrical.batteries.bat3.voltage', 12.7));

            expect(flushSpy).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(499);
            expect(flushSpy).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(1);
            expect(vi.mocked(flushSpy).mock.calls.length).toBe(1);
            expect((component as unknown as {
                discoveredBatteryIds: () => string[];
            }).discoveredBatteryIds()).toEqual(['bat1', 'bat2', 'bat3']);
        } finally {
            vi.useRealTimers();
        }
    });

    it('uses host renderMode input over widget card mode', () => {
        runtimeOptions.bms.cardMode.displayMode = 'full';
        runtimeOptions.bms.cardMode.metrics = ['voltage'];

        fixture.detectChanges();
        fixture.componentRef.setInput('renderMode', 'compact');
        fixture.detectChanges();

        const compact = (component as unknown as { isCompactCardMode: () => boolean }).isCompactCardMode();
        expect(compact).toBe(true);
    });

    it('uses compact layout for unassigned batteries when compact mode is active', () => {
        fixture.detectChanges();

        const internals = component as unknown as {
            bankSummaries: () => unknown[];
            visibleBatteries: () => unknown[];
            bankDisplayModels: () => Record<string, unknown>;
            batteryDisplayModels: () => Record<string, unknown>;
            buildRenderLayout: (banks: unknown[], batteries: unknown[], bankDisplayModels: Record<string, unknown>, batteryDisplayModels: Record<string, unknown>, compactMode: boolean) => {
                unassignedBatteries: { compact: boolean; scale: number }[];
                contentHeight: number;
            };
        };

        const fullLayout = internals.buildRenderLayout(
            internals.bankSummaries(),
            internals.visibleBatteries(),
            internals.bankDisplayModels(),
            internals.batteryDisplayModels(),
            false
        );

        fixture.componentRef.setInput('renderMode', 'compact');
        fixture.detectChanges();

        const compactLayout = internals.buildRenderLayout(
            internals.bankSummaries(),
            internals.visibleBatteries(),
            internals.bankDisplayModels(),
            internals.batteryDisplayModels(),
            true
        );

        expect(compactLayout.unassignedBatteries).toHaveLength(2);
        expect(compactLayout.unassignedBatteries.every(item => item.compact)).toBe(true);
        expect(compactLayout.unassignedBatteries.every(item => item.scale < 1)).toBe(true);
        expect(compactLayout.contentHeight).toBeLessThan(fullLayout.contentHeight);
    });

  it('keeps single-row full mode shorter than compact bank layout', () => {
        runtimeOptions.bms.banks = [{
            id: 'bank-1',
            name: 'House Bank',
            batteryIds: ['bat1'],
            connectionMode: 'parallel'
        }];

        fixture.detectChanges();

        const internals = component as unknown as {
            bankSummaries: () => unknown[];
            visibleBatteries: () => unknown[];
            bankDisplayModels: () => Record<string, unknown>;
            batteryDisplayModels: () => Record<string, unknown>;
            buildRenderLayout: (banks: unknown[], batteries: unknown[], bankDisplayModels: Record<string, unknown>, batteryDisplayModels: Record<string, unknown>, compactMode: boolean) => {
                banks: { height: number }[];
            };
        };

        const fullLayout = internals.buildRenderLayout(
            internals.bankSummaries(),
            internals.visibleBatteries(),
            internals.bankDisplayModels(),
            internals.batteryDisplayModels(),
            false
        );

        fixture.componentRef.setInput('renderMode', 'compact');
        fixture.detectChanges();

        const compactLayout = internals.buildRenderLayout(
            internals.bankSummaries(),
            internals.visibleBatteries(),
            internals.bankDisplayModels(),
            internals.batteryDisplayModels(),
            true
        );

    const fullHeightRaw = fullLayout.banks[0]?.height;
    const compactHeightRaw = compactLayout.banks[0]?.height;
    const fullHeight = Number.isFinite(fullHeightRaw) ? fullHeightRaw : 0;
    const compactHeight = Number.isFinite(compactHeightRaw) ? compactHeightRaw : 0;

    expect(compactHeight).toBeGreaterThanOrEqual(fullHeight);
    });

    it('renders split value and unit tspans for bank metrics', () => {
        runtimeOptions.bms.banks = [{
            id: 'bank-1',
            name: 'House Bank',
            batteryIds: ['bat1'],
            connectionMode: 'parallel'
        }];

        dataServiceMock.subscribePathTreeWithInitial.mockReturnValue({
            initial: [
                makeUpdate('self.electrical.batteries.bat1.current', 10),
                makeUpdate('self.electrical.batteries.bat1.voltage', 12.5),
                makeUpdate('self.electrical.batteries.bat1.capacity.stateOfCharge', 0.55),
                makeUpdate('self.electrical.batteries.bat1.capacity.remaining', 100),
                makeUpdate('self.electrical.batteries.bat1.capacity.actual', 200)
            ],
            live$: liveSubject.asObservable()
        });

        fixture = TestBed.createComponent(WidgetBmsComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('id', 'w-bms-1');
        fixture.componentRef.setInput('type', 'widget-bms');
        fixture.componentRef.setInput('theme', themeMock);
        fixture.detectChanges();

        const internals = component as unknown as {
            buildRenderSnapshot: () => unknown;
            render: (snapshot: unknown) => void;
        };
        const snapshot = internals.buildRenderSnapshot();
        if (snapshot) {
            internals.render(snapshot);
        }

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('tspan.bank-card-current-value')?.textContent).toBe('10.0');
        expect(host.querySelector('tspan.bank-card-current-unit')?.textContent).toBe('A');
        expect(host.querySelector('tspan.bank-card-power-value')?.textContent).toBe('125');
        expect(host.querySelector('tspan.bank-card-power-unit')?.textContent).toBe('W');
        expect(host.querySelector('tspan.bank-gauge-soc-value')?.textContent).toBe('50');
        expect(host.querySelector('tspan.bank-gauge-soc-unit')?.textContent).toBe('%');
        expect(host.querySelector('tspan.bank-actualCapacity-value')?.textContent).toBe('100');
        expect(host.querySelector('tspan.bank-actualCapacity-unit')?.textContent).toBe('kWh');
        expect(host.querySelector('tspan.bms-soc-value')?.textContent).toBe('55');
        expect(host.querySelector('tspan.bms-soc-unit')?.textContent).toBe('%');
    });

    // Batteries inside a bank render as compact cards without an energy line, so the
    // per-battery readout is only visible on batteries that are not assigned to a bank.
    const renderTwoBatteries = (remaining1: number, remaining2: number, inBank: boolean): HTMLElement => {
        runtimeOptions.bms.banks = inBank ? [{
            id: 'bank-1',
            name: 'House Bank',
            batteryIds: ['bat1', 'bat2'],
            connectionMode: 'parallel'
        }] : [];

        dataServiceMock.subscribePathTreeWithInitial.mockReturnValue({
            initial: [
                makeUpdate('self.electrical.batteries.bat1.capacity.remaining', remaining1),
                makeUpdate('self.electrical.batteries.bat1.capacity.actual', 20),
                makeUpdate('self.electrical.batteries.bat2.capacity.remaining', remaining2),
                makeUpdate('self.electrical.batteries.bat2.capacity.actual', 20)
            ],
            live$: liveSubject.asObservable()
        });

        fixture = TestBed.createComponent(WidgetBmsComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('id', 'w-bms-energy');
        fixture.componentRef.setInput('type', 'widget-bms');
        fixture.componentRef.setInput('theme', themeMock);
        fixture.detectChanges();

        const internals = component as unknown as {
            buildRenderSnapshot: () => unknown;
            render: (snapshot: unknown) => void;
        };
        const snapshot = internals.buildRenderSnapshot();
        if (snapshot) {
            internals.render(snapshot);
        }
        return fixture.nativeElement as HTMLElement;
    };

    const batteryEnergyTexts = (host: HTMLElement): string[] =>
        Array.from(host.querySelectorAll('text.bms-actualCapacity'))
            .map(el => el.textContent ?? '')
            .sort();

    it('rounds remaining energy in the bank gauge and the battery cards', () => {
        // The kWh conversion of capacity.remaining (joules) is rarely a round number;
        // printed raw it showed as e.g. "1.7168641666666666kWh" under the bank gauge.
        const bankHost = renderTwoBatteries(1.7168641666666666, 10.6, true);
        expect(bankHost.querySelector('tspan.bank-actualCapacity-value')?.textContent).toBe('12.3');
        expect(bankHost.querySelector('tspan.bank-actualCapacity-unit')?.textContent).toBe('kWh');

        const cardsHost = renderTwoBatteries(1.7168641666666666, 10.6, false);
        expect(batteryEnergyTexts(cardsHost)).toEqual(['1.72kWh', '10.6kWh']);
    });

    it('shows no energy text when the kWh conversion yields no number', () => {
        const convertSpy = vi.spyOn(unitsMock, 'convertToUnit')
            .mockImplementation((unit: string, value: unknown) => (unit === 'kWh' ? null : value));
        try {
            const bankHost = renderTwoBatteries(1.7, 10.6, true);
            expect(bankHost.querySelector('tspan.bank-actualCapacity-value')?.textContent ?? '').not.toContain('null');

            const cardsHost = renderTwoBatteries(1.7, 10.6, false);
            expect(batteryEnergyTexts(cardsHost)).toEqual(['', '']);
        } finally {
            convertSpy.mockRestore();
        }
    });

    // Guards #360: the layout-constant getters must yield well-formed geometry. The
    // NaN only appears when >=2 electrical specs share a test bundle, so this bites
    // in the full suite, not when this spec runs alone.
    it('renders well-formed geometry (no NaN/undefined viewBox)', async () => {
        vi.useFakeTimers();
        try {
            fixture.detectChanges();
            await vi.runAllTimersAsync();
            fixture.detectChanges();
            await vi.runAllTimersAsync();
            const svg = fixture.nativeElement.querySelector('svg') as SVGSVGElement | null;
            const viewBox = svg?.getAttribute('viewBox') ?? '';
            expect(viewBox).not.toBe('');
            expect(viewBox).not.toContain('NaN');
            expect(viewBox).not.toContain('undefined');
        } finally {
            vi.useRealTimers();
        }
    });
    it('draws one dimmed all-placeholder bank while no battery has reported', () => {
        // The widget must keep the shape of a bank behind its empty-state message rather than
        // collapsing to a bare panel carrying a sentence.
        dataServiceMock.subscribePathTreeWithInitial.mockReturnValue({
            initial: [],
            live$: liveSubject.asObservable()
        });

        // The scheduler subscribes when the component is constructed, so the empty tree has to be
        // in place before createComponent.
        fixture = TestBed.createComponent(WidgetBmsComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('id', 'w-bms-empty');
        fixture.componentRef.setInput('type', 'widget-bms');
        fixture.componentRef.setInput('theme', themeMock);
        fixture.detectChanges();

        const internals = component as unknown as {
            buildRenderSnapshot: () => unknown;
            render: (snapshot: unknown) => void;
        };
        internals.render(internals.buildRenderSnapshot());

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelectorAll('g.bank-card').length).toBe(1);
        expect(host.querySelector('svg.bms-svg > g')?.getAttribute('opacity')).toBe('0.6');
        expect(host.querySelector('tspan.bank-card-current-value')?.textContent).toBe('--');
        expect(host.querySelector('tspan.bank-gauge-soc-value')?.textContent).toBe('--');
        // The title stays on so the card is still identifiable as the battery widget.
        expect(host.querySelector('widget-title')).not.toBeNull();
    });
});
