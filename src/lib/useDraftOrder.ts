import { useMemo } from "react";
import type { BracketFile, Drafts, Matchups, PicksOwned, Team } from "./types";
import { useJson } from "./useJson";
import { currentPickClass } from "./seasons";
import { draftOrder, pickHolders, type DraftOrder } from "./playoffPicture";

/**
 * The next rookie draft: its order (lib/playoffPicture.draftOrder) and who
 * holds each pick in it.
 *
 * One hook for the League screen's band and the Draft screen's board, so the
 * two cannot disagree about who picks where. `on` is the league capability
 * (`caps.picks`): future picks are a dynasty asset, and a league without them
 * fetches nothing.
 *
 * WHICH DRAFT, AND WHICH SEASON SETS IT. The draft is the next class nobody
 * has drafted (`currentPickClass`), and its order comes from the season
 * before it. In season that is the roster season, moving every week. From the
 * rollover until the draft is held it is LAST season, finished and final,
 * which is exactly when the order matters most. Once that draft is recorded
 * the next one hangs on a season with no games in it, and there is no order
 * to show: `order` is null rather than twelve teams sorted on 0-0.
 *
 * The source season's bracket.json does not exist until a playoff game has
 * been decided, so its 404 is the normal case for fourteen weeks and reads as
 * "no bracket yet", never as a failure.
 */
export function useDraftOrder(rosterSeason: string | null, on: boolean) {
  const rs = on ? rosterSeason : null;
  const draftsQ = useJson<Drafts>(rs ? "drafts.json" : null);
  const drafts = draftsQ.data;
  /** the class being drafted next; null until drafts.json has landed */
  const season = useMemo(() => currentPickClass(rs, drafts), [rs, drafts]);
  const src = season != null ? String(season - 1) : null;
  const teamsQ = useJson<Team[]>(src ? `${src}/teams.json` : null);
  const mwQ = useJson<Matchups>(src ? `${src}/matchups.json` : null);
  const bracket = useJson<BracketFile>(src ? `${src}/bracket.json` : null).data;
  const owned = useJson<PicksOwned>(rs ? "picks_owned.json" : null).data;
  /** today's names, which a finished season's file may no longer carry */
  const now = useJson<Team[]>(rs && src !== rs ? `${rs}/teams.json` : null).data;
  const teams = teamsQ.data, mw = mwQ.data;
  const order = useMemo<DraftOrder | null>(() => {
    if (!teams || !mw) return null;
    // nothing played in the season that sets it: there is no order yet
    if (teams.every(t => t.wins + t.losses + t.ties === 0)) return null;
    return draftOrder(teams, mw, bracket);
  }, [teams, mw, bracket]);
  const holders = useMemo(
    () => (season != null ? pickHolders(owned, season) : new Map<number, Map<number, number>>()),
    [owned, season]);
  /** rid -> the franchise as it is called today */
  const names = useMemo(
    () => new Map((now ?? teams ?? []).map(t => [t.roster_id, { team: t.team, manager: t.manager }])),
    [now, teams]);
  return {
    season, order, holders, teams, names,
    /** settled: both files are in, or one of them failed */
    ready: (!!teams && !!mw) || teamsQ.error || mwQ.error || draftsQ.error,
    error: teamsQ.error || mwQ.error || draftsQ.error,
  };
}
