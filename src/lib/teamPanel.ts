import { createContext, useContext } from 'react'

/** Lets any team logo/name open the team schedule panel without prop drilling. */
export const OpenTeamContext = createContext<(teamId: string) => void>(() => {})
export const useOpenTeam = () => useContext(OpenTeamContext)
