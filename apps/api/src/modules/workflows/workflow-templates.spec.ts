import { TriggerType } from '@prisma/client';
import { WORKFLOW_TEMPLATES } from './workflow-templates';
import { ACTION_TYPES } from './workflow.types';

describe('workflow templates', () => {
  it('exposes unique keys and names', () => {
    const keys = WORKFLOW_TEMPLATES.map((template) => template.key);
    const names = WORKFLOW_TEMPLATES.map((template) => template.name);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it('declares exactly one trigger node matching the template trigger', () => {
    for (const template of WORKFLOW_TEMPLATES) {
      const triggers = template.graph.nodes.filter((node) => node.type === 'trigger');
      expect(triggers).toHaveLength(1);
      expect(Object.values(TriggerType)).toContain(template.triggerType);
      expect(triggers[0].config.triggerType ?? template.triggerType).toBe(template.triggerType);
      expect(template.graph.edges.some((edge) => edge.source === triggers[0].id)).toBe(true);
    }
  });

  it('only uses action types the engine implements', () => {
    for (const template of WORKFLOW_TEMPLATES) {
      for (const node of template.graph.nodes) {
        if (node.type !== 'action') continue;
        expect(ACTION_TYPES).toContain(node.config.action);
      }
    }
  });

  it('wires every edge between known nodes and leaves no orphan actions', () => {
    for (const template of WORKFLOW_TEMPLATES) {
      const ids = new Set(template.graph.nodes.map((node) => node.id));
      const reachable = new Set(template.graph.edges.map((edge) => edge.target));
      for (const edge of template.graph.edges) {
        expect(ids.has(edge.source)).toBe(true);
        expect(ids.has(edge.target)).toBe(true);
      }
      for (const node of template.graph.nodes) {
        if (node.type === 'trigger') continue;
        expect(reachable.has(node.id)).toBe(true);
      }
    }
  });
});
