export interface OperationalReadModelReader<TFilters, TSnapshot> {
  execute(municipalityId: string, filters: TFilters): Promise<TSnapshot>;
}
