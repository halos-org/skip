import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { EmbedModeService, parseWidgetRouteType } from './embed-mode.service';

// The service reads window.location.search ONCE at construction. jsdom (and the test harness'
// window.location shim) keep search as a writable property, so each case sets it, then constructs a
// fresh root instance to read it.
describe('EmbedModeService', () => {
  const originalSearch = window.location.search;
  const originalHash = window.location.hash;

  function construct(search: string, hash = ''): EmbedModeService {
    window.location.search = search;
    window.location.hash = hash;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    return TestBed.inject(EmbedModeService);
  }

  afterEach(() => {
    window.location.search = originalSearch;
    window.location.hash = originalHash;
  });

  it('reads embed=1 and profile=day from the pre-hash query', () => {
    const svc = construct('?embed=1&profile=day');
    expect(svc.embed()).toBe(true);
    expect(svc.profile()).toBe('day');
  });

  it('defaults to not-embedded with no profile when there is no query string', () => {
    const svc = construct('');
    expect(svc.embed()).toBe(false);
    expect(svc.profile()).toBeNull();
  });

  it('treats an empty profile value as no profile', () => {
    const svc = construct('?profile=');
    expect(svc.profile()).toBeNull();
    expect(svc.embed()).toBe(false);
  });

  it('honors embed=false as OFF', () => {
    expect(construct('?embed=false').embed()).toBe(false);
  });

  it('honors embed=0 as OFF', () => {
    expect(construct('?embed=0').embed()).toBe(false);
  });

  it('treats a valueless embed flag as ON (presence-based)', () => {
    expect(construct('?embed').embed()).toBe(true);
  });

  it('trims surrounding whitespace from the profile value', () => {
    expect(construct('?profile=%20day%20').profile()).toBe('day');
  });

  it('latches the single-widget route type from the boot hash', () => {
    expect(construct('?embed=1', '#/widget/widget-wind-steer').widgetType()).toBe('widget-wind-steer');
  });

  it('has no widget type when the boot route is not the single-widget route', () => {
    expect(construct('?embed=1', '').widgetType()).toBeNull();
  });
});

describe('parseWidgetRouteType', () => {
  it('returns the type of the single-widget route', () => {
    expect(parseWidgetRouteType('#/widget/widget-wind-steer')).toBe('widget-wind-steer');
  });

  it('ignores a trailing slash, matrix params or a query on the hash route', () => {
    expect(parseWidgetRouteType('#/widget/widget-wind-steer/')).toBe('widget-wind-steer');
    expect(parseWidgetRouteType('#/widget/widget-wind-steer;x=1')).toBe('widget-wind-steer');
    expect(parseWidgetRouteType('#/widget/widget-wind-steer?x=1')).toBe('widget-wind-steer');
  });

  it('returns null for the widget settings panel route', () => {
    expect(parseWidgetRouteType('#/widget-config/widget-wind-steer')).toBeNull();
  });

  it('returns null for other routes, an empty hash and a widget route without a type', () => {
    expect(parseWidgetRouteType('')).toBeNull();
    expect(parseWidgetRouteType('#/')).toBeNull();
    expect(parseWidgetRouteType('#/page/0')).toBeNull();
    expect(parseWidgetRouteType('#/widget/')).toBeNull();
    expect(parseWidgetRouteType('#/widget/a/b')).toBeNull();
  });
});
