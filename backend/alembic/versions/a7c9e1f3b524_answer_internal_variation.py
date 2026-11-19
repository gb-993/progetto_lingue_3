"""risposte: spunta "Internal variation"

La risposta contrasta con quella a un'altra domanda della stessa lingua
(parlanti diversi). Si mette solo su YES/NO e richiede un commento. Anche
l'archivio delle domande cancellate la conserva. Le righe esistenti partono
senza spunta.

Revision ID: a7c9e1f3b524
Revises: f8c1d3e5a729
Create Date: 2026-11-18 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7c9e1f3b524'
down_revision: Union[str, Sequence[str], None] = 'f8c1d3e5a729'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'answers',
        sa.Column('internal_variation', sa.Boolean(), nullable=False, server_default=sa.text('false')),
    )
    op.add_column(
        'archived_answers',
        sa.Column('internal_variation', sa.Boolean(), nullable=False, server_default=sa.text('false')),
    )


def downgrade() -> None:
    op.drop_column('archived_answers', 'internal_variation')
    op.drop_column('answers', 'internal_variation')
