/*
    Egaroucid (GPL-3.0-or-later, https://github.com/Nyanyan/Egaroucid) for the browser.

    The full engine with its full evaluation, answering what the app asks the console for with `hint 64`: the value of
    every legal move at a level. Book moves take the book's value, as the console does; the rest are searched one at a
    time, best first, each search restricted to the moves not yet valued.

    Resources are read from the in-memory file system under /eg/resources/ (written there by the page before eg_init).
*/
#include <emscripten/emscripten.h>
#include "engine/engine_all.hpp"

namespace {
bool g_book = false;
}

extern "C" {

/** Returns 1 with the book, 0 without, -1 if the evaluation didn't load. */
EMSCRIPTEN_KEEPALIVE int eg_init(int n_threads, int use_book) {
    thread_pool.resize(std::max(0, n_threads - 1));
    bit_init();
    mobility_init();
    flip_init();
    last_flip_init();
    endsearch_init();
#if USE_MPC_PRE_CALCULATION
    mpc_init();
#endif
    move_ordering_init();
#if USE_CHANGEABLE_HASH_LEVEL
    hash_resize(DEFAULT_HASH_LEVEL, DEFAULT_HASH_LEVEL, "/eg/", false);
#else
    hash_tt_init("/eg/", false);
#endif
    stability_init();
    if (!evaluate_init("/eg/resources/eval.egev2", "/eg/resources/eval_move_ordering_end.egev", false)) return -1;
    g_book = use_book && book_init("/eg/resources/book.egbk3", false);
    return g_book ? 1 : 0;
}

/**
 * cells: 64 squares from a1 (a1 b1 ... h1 a2 ...), 0 black, 1 white, -1 empty; player: 0 black, 1 white to move.
 * values / depths: 64 slots, filled for legal moves only (depth -1 for a book value). Returns the number of legal moves.
 * nodes: total nodes searched.
 */
EMSCRIPTEN_KEEPALIVE int eg_values(const int *cells, int player, int level, int *values, int *depths, double *nodes) {
    int arr[HW2];
    for (int i = 0; i < HW2; ++i) arr[i] = cells[i] == 0 ? BLACK : cells[i] == 1 ? WHITE : VACANT;
    Board board;
    board.translate_from_arr(arr, player);
    uint64_t legal = board.get_legal();
    int n = 0;
    uint64_t total = 0;
    if (g_book) {
        for (Book_value b : book.get_all_moves_with_value(&board)) {
            values[HW2_M1 - b.policy] = b.value;
            depths[HW2_M1 - b.policy] = -1;
            legal &= ~(1ULL << b.policy);
            ++n;
        }
    }
    global_searching = true;
    while (legal) {
        Search_result r = ai_legal(board, level, true, 0, true, false, legal);
        values[HW2_M1 - r.policy] = r.value;
        depths[HW2_M1 - r.policy] = r.depth;
        total += r.nodes;
        legal &= ~(1ULL << r.policy);
        ++n;
    }
    *nodes = (double)total;
    return n;
}

}
