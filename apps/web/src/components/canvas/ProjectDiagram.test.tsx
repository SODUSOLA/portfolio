import type { Diagram } from '@portfolio/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { layoutDiagram, ProjectDiagram, wrapLabel } from './ProjectDiagram';

const diagram: Diagram = {
  nodes: [
    { id: 'a', label: 'Merchant app', x: 0, y: 0 },
    { id: 'b', label: 'Billing API (API-key auth)', x: 260, y: 0 },
    { id: 'c', label: 'PostgreSQL', x: 260, y: 150 },
  ],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
  ],
};

describe('wrapLabel', () => {
  it('breaks at spaces and never splits a word', () => {
    expect(wrapLabel('Billing API (API-key auth)', 14)).toEqual(['Billing API', '(API-key auth)']);
    expect(wrapLabel('Short')).toEqual(['Short']);
  });
});

describe('layoutDiagram', () => {
  it('shifts everything into a positive viewBox with every box inside it', () => {
    const layout = layoutDiagram(diagram);
    for (const box of layout.boxes) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(layout.width);
      expect(box.y + box.height).toBeLessThanOrEqual(layout.height);
    }
  });

  it('draws each arrow between the borders of its two boxes, not through their centres', () => {
    const layout = layoutDiagram(diagram);
    const [a, b] = layout.boxes;
    const line = layout.lines[0]!;
    // a is left of b: the line leaves a's right edge and arrives at b's left edge.
    expect(line.x1).toBeCloseTo(a!.x + a!.width);
    expect(line.x2).toBeCloseTo(b!.x);
  });

  it('makes taller boxes for labels that wrap onto more lines', () => {
    const [short, long] = layoutDiagram(diagram).boxes;
    expect(long!.height).toBeGreaterThan(short!.height);
  });
});

describe('<ProjectDiagram>', () => {
  it('is one labelled image that describes the connections for screen readers', () => {
    render(<ProjectDiagram diagram={diagram} title="Billing" />);
    const image = screen.getByRole('img');
    expect(image.getAttribute('aria-label')).toBe(
      'Architecture diagram for Billing: Merchant app to Billing API (API-key auth); Billing API (API-key auth) to PostgreSQL',
    );
  });
});
