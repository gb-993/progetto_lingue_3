"""lingue preferite per utente

Revision ID: a4c8e2f61b07
Revises: d17f1b68598f
Create Date: 2026-12-12 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a4c8e2f61b07'
down_revision: Union[str, Sequence[str], None] = 'd17f1b68598f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'favorite_languages',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('language_id', sa.String(length=10), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['language_id'], ['languages.id'], onupdate='CASCADE', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id', 'language_id'),
    )


def downgrade() -> None:
    op.drop_table('favorite_languages')
