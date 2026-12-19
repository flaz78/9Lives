// Copyright (c) 2026 Flavio Cerato
import { createHash } from 'node:crypto';
import fs from 'fs/promises';
import path from 'path';
import yaml from 'js-yaml';
import { logger } from '../util/logger.js';

export interface SkillDefinition {
    name: string;
    version: string;
    revision?: string;
    description: string;
    tools: Array<{
        name: string;
        description: string;
        input: any;
    }>;
    rules: string;
}

export class SkillLoader {
    private skills: Map<string, SkillDefinition> = new Map();

    constructor(private skillsDir: string) { }

    async loadAll(allowed?:string[]) {
        const next = new Map<string,SkillDefinition>();
        const entries = await fs.readdir(this.skillsDir,{withFileTypes:true}).catch(()=>[]);
        for (const folder of entries) {
            if (!folder.isDirectory() || (allowed && !allowed.includes(folder.name))) continue;
            const dir = path.join(this.skillsDir,folder.name);
            const files = (await fs.readdir(dir,{withFileTypes:true})).filter(f=>f.name.toLowerCase()==='skill.md');
            if (files.length !== 1 || !files[0].isFile()) continue;
            const skill = await this.loadSkill(path.join(dir,files[0].name),folder.name);
            if (skill) next.set(folder.name,skill);
        }
        this.skills = next;
    }

    private async loadSkill(filePath: string,folder:string) {
        try {
            const content = await fs.readFile(filePath, 'utf8');
            if (content.length > 512000) return;
            const parts = content.replace(/^\uFEFF/,'').split(/^---\s*$/m);
            if (parts.length < 3) return;

            const frontmatter = yaml.load(parts[1]) as any;
            if (frontmatter?.name !== folder || !/^[\w-]+$/.test(folder) ||
                typeof frontmatter.description !== 'string' || !Array.isArray(frontmatter.tools) ||
                !frontmatter.tools.every((t:any)=>typeof t?.name==='string' && /^[\w.-]+$/.test(t.name)
                    && typeof t.description==='string' && (!t.input || t.input.type==='object'))) {
                throw Error('Invalid local skill');
            }
            const revision = createHash('sha256').update(content).digest('hex');
            const pins = JSON.parse(process.env.SKILL_PINS || '{}');
            if (process.env.SKILL_PINS && pins[folder] !== revision) return;
            const body = parts.slice(2).join('---');

            const rulesMatch = body.match(/# Regole d[’']uso\r?\n([\s\S]*?)(?=\r?\n#|$)/);

            const skill: SkillDefinition = {
                ...frontmatter,
                version: String(frontmatter.version ?? 'legacy'), revision,
                rules: rulesMatch ? rulesMatch[1].trim() : '',
            };

            return skill;
        } catch {
            logger.warn('Invalid skill metadata ignored');
        }
    }

    getSkill(name: string) {
        return this.skills.get(name);
    }

    getAll() {
        return Array.from(this.skills.values());
    }
}
