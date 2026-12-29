import { createCommandGroup } from '../../utils/commandGroup.js';
import stats from './modules/stats.js';
import { cofnij, przebuduj, sprzataj } from './modules/przebuduj.js';

export default createCommandGroup({
    name: 'bot',
    description: 'Bot statistics and the server rebuild',
    members: [
        stats,
        przebuduj,
        cofnij,
        sprzataj,
    ],
});
