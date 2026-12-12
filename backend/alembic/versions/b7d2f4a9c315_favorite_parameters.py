"""parametri preferiti per utente

Revision ID: b7d2f4a9c315
Revises: a4c8e2f61b07
Create Date: 2026-12-12 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b7d2f4a9c315'
down_revision: Union[str, Sequence[str], None] = 'a4c8e2f61b07'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'favorite_parameters',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('parameter_id', sa.String(length=10), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['parameter_id'], ['parameter_defs.id'], onupdate='CASCADE', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id', 'parameter_id'),
    )


def downgrade() -> None:
    op.drop_table('favorite_parameters')
