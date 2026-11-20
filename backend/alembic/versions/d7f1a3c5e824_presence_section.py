"""presence per sezione: campo in cui si trova l'utente e ultimo tasto premuto

Revision ID: d7f1a3c5e824
Revises: c5e9a3b7d214
Create Date: 2026-11-20 22:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd7f1a3c5e824'
down_revision: Union[str, Sequence[str], None] = 'c5e9a3b7d214'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('editing_sessions', sa.Column('section', sa.String(length=60), nullable=True))
    op.add_column('editing_sessions', sa.Column('typing_at', sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column('editing_sessions', 'typing_at')
    op.drop_column('editing_sessions', 'section')
