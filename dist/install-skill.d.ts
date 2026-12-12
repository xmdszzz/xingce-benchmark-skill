export type SupportedHarness = "codex" | "claude-code" | "cursor";
export interface InstallSkillOptions {
    harness: SupportedHarness;
    destination?: string | undefined;
}
export interface InstalledSkill {
    harness: SupportedHarness;
    destination: string;
}
export declare function installSkill(options: InstallSkillOptions): Promise<InstalledSkill>;
//# sourceMappingURL=install-skill.d.ts.map