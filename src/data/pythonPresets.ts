export interface PythonPreset {
  id: 'minimax' | 'tactical' | 'random';
  label: string;
  summary: string;
  code: string;
}

export const PYTHON_PRESETS: PythonPreset[] = [
  {
    id: 'minimax',
    label: 'Minimax',
    summary: 'Olası tüm hamleleri hesaplayan yenilmez özyinelemeli arama algoritması.',
    code: `"""Özyinelemeli Minimax araması kullanan XOX (Tic-Tac-Toe) motoru."""

WIN_LINES = [
    (0, 1, 2), (3, 4, 5), (6, 7, 8),
    (0, 3, 6), (1, 4, 7), (2, 5, 8),
    (0, 4, 8), (2, 4, 6),
]


def check_winner(board):
    for a, b, c in WIN_LINES:
        if board[a] is not None and board[a] == board[b] == board[c]:
            return board[a], [a, b, c]
    if all(cell is not None for cell in board):
        return "DRAW", None
    return None, None


def minimax(board, depth, is_maximizing, ai_player, human_player):
    winner, _ = check_winner(board)
    if winner == ai_player:
        return 10 - depth
    if winner == human_player:
        return depth - 10
    if winner == "DRAW":
        return 0

    if is_maximizing:
        best = -100
        for i in range(9):
            if board[i] is None:
                board[i] = ai_player
                best = max(best, minimax(board, depth + 1, False, ai_player, human_player))
                board[i] = None
        return best
    else:
        best = 100
        for i in range(9):
            if board[i] is None:
                board[i] = human_player
                best = min(best, minimax(board, depth + 1, True, ai_player, human_player))
                board[i] = None
        return best


def evaluate_moves(board, player):
    opponent = "O" if player == "X" else "X"
    scores = {}
    for i in range(9):
        if board[i] is None:
            board[i] = player
            scores[i] = minimax(board, 0, False, player, opponent)
            board[i] = None
    return scores


def choose_move(board, player):
    # Boş tahtada hızlı açılış optimizasyonu
    if all(cell is None for cell in board):
        print(f"[Minimax] {player} için açılış hamlesi: merkez kare (4)")
        return 4

    scores = evaluate_moves(board, player)
    best_move = max(scores, key=lambda idx: scores[idx])
    print(f"[Minimax] {len(scores)} hamle değerlendirildi -> seçilen kare: {best_move} (skor={scores[best_move]})")
    return best_move


def format_board(board):
    cells = [c if c is not None else str(i) for i, c in enumerate(board)]
    rows = [" | ".join(cells[r:r + 3]) for r in range(0, 9, 3)]
    return "\\n---------\\n".join(rows)


if __name__ == "__main__":
    demo_board = [None] * 9
    turn = "X"
    print("Minimax kendi kendine oyun simülasyonu başlatılıyor:\\n")
    while True:
        move = choose_move(demo_board, turn)
        demo_board[move] = turn
        winner, line = check_winner(demo_board)
        if winner is not None:
            print("\\nSon Tahta:")
            print(format_board(demo_board))
            sonuc = "BERABERE" if winner == "DRAW" else f"{winner} KAZANDI"
            print(f"\\nSonuç: {sonuc}" + (f" (hat: {line})" if line else ""))
            break
        turn = "O" if turn == "X" else "X"
`,
  },
  {
    id: 'tactical',
    label: 'Taktiksel',
    summary: 'Kural tabanlı Python mantığı: kazan, tehdidi engelle, merkezi veya köşeyi al.',
    code: `"""Kural tabanlı taktiksel sezgisel yöntem kullanan XOX motoru."""

WIN_LINES = [
    (0, 1, 2), (3, 4, 5), (6, 7, 8),
    (0, 3, 6), (1, 4, 7), (2, 5, 8),
    (0, 4, 8), (2, 4, 6),
]


def check_winner(board):
    for a, b, c in WIN_LINES:
        if board[a] is not None and board[a] == board[b] == board[c]:
            return board[a], [a, b, c]
    if all(cell is not None for cell in board):
        return "DRAW", None
    return None, None


def find_winning_square(board, target_player):
    for i in range(9):
        if board[i] is None:
            board[i] = target_player
            winner, _ = check_winner(board)
            board[i] = None
            if winner == target_player:
                return i
    return None


def evaluate_moves(board, player):
    opponent = "O" if player == "X" else "X"
    scores = {}
    for i in range(9):
        if board[i] is not None:
            continue
        board[i] = player
        if check_winner(board)[0] == player:
            scores[i] = 10
            board[i] = None
            continue
        board[i] = opponent
        if check_winner(board)[0] == opponent:
            scores[i] = 8
            board[i] = None
            continue
        board[i] = None
        if i == 4:
            scores[i] = 5
        elif i in (0, 2, 6, 8):
            scores[i] = 3
        else:
            scores[i] = 1
    return scores


def choose_move(board, player):
    opponent = "O" if player == "X" else "X"

    win_sq = find_winning_square(board, player)
    if win_sq is not None:
        print(f"[Taktiksel] {win_sq} numaralı kareyle anında kazanılıyor")
        return win_sq

    block_sq = find_winning_square(board, opponent)
    if block_sq is not None:
        print(f"[Taktiksel] {opponent} tehdidi {block_sq} numaralı karede engelleniyor")
        return block_sq

    for preferred in (4, 0, 2, 6, 8, 1, 3, 5, 7):
        if board[preferred] is None:
            print(f"[Taktiksel] Öncelikli kare seçildi: {preferred}")
            return preferred

    raise RuntimeError("Boş kare kalmadı.")


if __name__ == "__main__":
    sample = ["X", None, "O", None, "X", None, None, None, None]
    print("Örnek tahta üzerinde taktiksel hamle testi:", sample)
    pick = choose_move(sample, "O")
    print("Python seçimi:", pick)
`,
  },
  {
    id: 'random',
    label: 'Rastgele',
    summary: 'Boş kareler arasından rastgele seçim yapan başlangıç seviyesi Python betiği.',
    code: `"""Rastgele seçim kullanan başlangıç seviyesi XOX Python betiği."""
import random

WIN_LINES = [
    (0, 1, 2), (3, 4, 5), (6, 7, 8),
    (0, 3, 6), (1, 4, 7), (2, 5, 8),
    (0, 4, 8), (2, 4, 6),
]


def check_winner(board):
    for a, b, c in WIN_LINES:
        if board[a] is not None and board[a] == board[b] == board[c]:
            return board[a], [a, b, c]
    if all(cell is not None for cell in board):
        return "DRAW", None
    return None, None


def choose_move(board, player):
    open_squares = [i for i, cell in enumerate(board) if cell is None]
    pick = random.choice(open_squares)
    print(f"[Rastgele] {player} oyuncusu {open_squares} arasından {pick} karesini seçti")
    return pick


if __name__ == "__main__":
    board = [None] * 9
    current = "X"
    for turn_num in range(1, 10):
        move = choose_move(board, current)
        board[move] = current
        winner, line = check_winner(board)
        if winner is not None:
            sonuc = "BERABERE" if winner == "DRAW" else f"{winner} KAZANDI"
            print(f"{turn_num}. hamlede bitti: {sonuc}")
            break
        current = "O" if current == "X" else "X"
`,
  },
];
