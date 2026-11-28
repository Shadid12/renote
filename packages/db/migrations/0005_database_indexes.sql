CREATE INDEX pages_rows ON pages(parent_id,kind,deleted_at,position,id);
CREATE INDEX properties_database ON properties(database_id,deleted_at,position);
CREATE INDEX options_property ON options(property_id,position);
CREATE INDEX views_database ON views(database_id);
