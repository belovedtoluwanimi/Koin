import "server-only";
import { cache } from "react";
import { findPublicOrganization } from "@/server/services/organizations";

/** One lookup per request, shared by the layout, pages and metadata. */
export const getPublicChurch = cache(findPublicOrganization);
